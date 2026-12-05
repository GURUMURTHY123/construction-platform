import { useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageSquare } from 'lucide-react';
import { createCommentSchema, type CommentDto } from '@site/shared';
import { Avatar, Button, ErrorState, Skeleton, Textarea } from '@/components/ui';
import { useAuth } from '@/features/auth/auth-context';
import { formatDateTime, formatRelative } from '@/lib/format';
import { appendComment, commentsKey } from './hooks';
import { describeTaskError } from './task-errors';
import { addCommentRequest, fetchComments } from './tasks-api';

interface TaskCommentsProps {
  taskId: string;
  projectId: string;
  /** Needs the EDIT level on tasks. Without it the list is read-only. */
  canComment: boolean;
}

interface PendingContext {
  tempId: string;
}

const TEMP_PREFIX = 'pending-';

/** Comments, oldest first. A new comment shows up at once and is swapped for the server copy when saved. */
export function TaskComments({ taskId, projectId, canComment }: TaskCommentsProps) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [body, setBody] = useState('');
  const [error, setError] = useState<string | null>(null);
  const counter = useRef(0);
  const key = commentsKey(taskId);

  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => fetchComments(taskId, signal),
  });

  const add = useMutation<CommentDto, unknown, string, PendingContext>({
    mutationFn: (text) => addCommentRequest(taskId, text),
    onMutate: async (text) => {
      // A fetch finishing after our optimistic append would erase it.
      await queryClient.cancelQueries({ queryKey: key });
      const tempId = `${TEMP_PREFIX}${counter.current++}`;
      const temporary: CommentDto = {
        id: tempId,
        taskId,
        projectId,
        authorId: user?.id ?? '',
        authorName: user?.name ?? 'You',
        body: text,
        createdAt: new Date().toISOString(),
      };
      queryClient.setQueryData<CommentDto[]>(key, (old) => appendComment(old, temporary));
      return { tempId };
    },
    onSuccess: (saved, _text, context) => {
      queryClient.setQueryData<CommentDto[]>(key, (old) =>
        appendComment(
          (old ?? []).filter((comment) => comment.id !== context.tempId),
          saved,
        ),
      );
    },
    onError: (failure, text, context) => {
      queryClient.setQueryData<CommentDto[]>(key, (old) =>
        (old ?? []).filter((comment) => comment.id !== context?.tempId),
      );
      // Give the text back so nothing the person typed is lost.
      setBody((current) => current || text);
      const message = describeTaskError(failure, 'comment');
      setError(message.description ?? message.title);
    },
  });

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    const result = createCommentSchema.shape.body.safeParse(body);
    if (!result.success) {
      setError(
        body.trim() === '' ? 'Write a comment first.' : 'Keep comments under 2000 characters.',
      );
      return;
    }
    setError(null);
    setBody('');
    add.mutate(result.data);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) submit();
  };

  return (
    <div className="flex flex-col gap-4">
      {query.isPending ? (
        <div className="flex flex-col gap-3" role="status" aria-label="Loading comments">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-4/5" />
        </div>
      ) : query.isError ? (
        <ErrorState
          title="Could not load comments"
          message="Check your connection and try again."
          onRetry={() => void query.refetch()}
          className="py-6"
        />
      ) : query.data.length === 0 ? (
        <p className="flex items-center gap-2 text-sm text-ink-muted">
          <MessageSquare aria-hidden="true" className="size-4" />
          No comments yet.
        </p>
      ) : (
        <ol className="flex flex-col gap-4" aria-label="Comments">
          {query.data.map((comment) => {
            const pending = comment.id.startsWith(TEMP_PREFIX);
            return (
              <li
                key={comment.id}
                className={pending ? 'flex gap-3 opacity-60' : 'flex gap-3'}
                aria-busy={pending || undefined}
              >
                <Avatar name={comment.authorName} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
                    <span className="font-medium text-ink">{comment.authorName}</span>
                    <time
                      dateTime={comment.createdAt}
                      title={formatDateTime(comment.createdAt)}
                      className="text-xs text-ink-muted"
                    >
                      {pending ? 'Sending…' : formatRelative(comment.createdAt)}
                    </time>
                  </p>
                  <p className="mt-0.5 text-sm break-words whitespace-pre-wrap text-ink">
                    {comment.body}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {canComment ? (
        <form onSubmit={submit} className="flex flex-col gap-2" noValidate>
          <Textarea
            aria-label="Add a comment"
            value={body}
            onChange={(event) => setBody(event.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Write a comment. Ctrl or Cmd + Enter to post."
            rows={3}
            invalid={Boolean(error)}
          />
          {error && (
            <p role="alert" className="text-sm text-danger-ink">
              {error}
            </p>
          )}
          <div className="flex justify-end">
            <Button type="submit" size="sm" loading={add.isPending} disabled={!query.isSuccess}>
              Post comment
            </Button>
          </div>
        </form>
      ) : (
        <p className="text-sm text-ink-muted">You can read comments but not add new ones.</p>
      )}
    </div>
  );
}
