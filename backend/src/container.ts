import type { Env } from './config/env';
import { systemClock } from './common/ports';
import type { Clock, PasswordHasher, StoragePort } from './common/ports';
import type { EventBus } from './common/events';
import { AccessTokenService } from './modules/auth/access-token-service';
import { BcryptHasher } from './modules/auth/bcrypt-hasher';
import { InMemoryEventBus } from './common/in-memory-event-bus';
import { createAuthController } from './modules/auth/auth.controller';
import { PasswordSetup } from './modules/auth/password-setup';
import { ApproverResolver } from './modules/approvals/approver-resolver';
import { ApprovalEngine } from './modules/approvals/approval-engine';
import { ApprovalHandlerRegistry } from './modules/approvals/approval-handler';
import { buildApprovalNotificationRules } from './modules/approvals/approval-notification-rules';
import { createApprovalController } from './modules/approvals/approvals.controller';
import {
  ApprovalRepository,
  ApprovalWorkflowRepository,
} from './modules/approvals/approvals.repository';
import { ApprovalService } from './modules/approvals/approvals.service';
import { WorkflowProvider } from './modules/approvals/workflow-provider';
import { MongoExpenseRecorder } from './modules/budget/expense-recorder';
import { ExpenseRepository } from './modules/budget/expenses.repository';
import { MaterialRequestApprovalHandler } from './modules/material-requests/material-request.handler';
import { createMaterialRequestController } from './modules/material-requests/material-requests.controller';
import { MaterialRequestRepository } from './modules/material-requests/material-requests.repository';
import { MaterialRequestService } from './modules/material-requests/material-requests.service';
import { AssignmentLookup } from './modules/contractors/assignment-lookup';
import { AssignmentService } from './modules/contractors/assignments.service';
import { buildContractorNotificationRules } from './modules/contractors/contractor-notification-rules';
import { ContractorPolicy } from './modules/contractors/contractor-policy';
import { createContractorController } from './modules/contractors/contractors.controller';
import {
  AssignmentRepository,
  ContractorRepository,
  ProgressRepository,
} from './modules/contractors/contractors.repository';
import { ContractorService } from './modules/contractors/contractors.service';
import { DocumentPolicy } from './modules/documents/document-policy';
import { registerDocumentCleanup } from './modules/documents/document-cleanup.subscriber';
import { createDocumentController } from './modules/documents/documents.controller';
import { DocumentRepository } from './modules/documents/documents.repository';
import { DocumentService } from './modules/documents/documents.service';
import { FileValidator } from './modules/documents/file-validator';
import { LocalDiskStorage } from './storage/local-disk-storage';
import { DashboardQueries } from './modules/dashboard/dashboard.queries';
import { DashboardService } from './modules/dashboard/dashboard.service';
import { createDashboardController } from './modules/dashboard/dashboard.controller';
import { BudgetService } from './modules/budget/budget.service';
import { createBudgetController } from './modules/budget/budget.controller';
import { InvoiceCost } from './modules/invoices/invoice-cost';
import { InvoiceApprovalHandler } from './modules/invoices/invoice.handler';
import { createInvoiceController } from './modules/invoices/invoices.controller';
import { InvoiceRepository } from './modules/invoices/invoices.repository';
import { InvoiceService } from './modules/invoices/invoices.service';
import { createAuditController } from './modules/audit/audit.controller';
import { AuditRepository } from './modules/audit/audit.repository';
import { AuditService } from './modules/audit/audit.service';
import { registerAuditSubscriber } from './modules/audit/audit.subscriber';
import { DeadlineScanner } from './modules/notifications/deadline-scanner';
import { coreNotificationRules } from './modules/notifications/notification-rules';
import { registerNotificationRules } from './modules/notifications/notification.subscriber';
import { createNotificationController } from './modules/notifications/notifications.controller';
import { NotificationRepository } from './modules/notifications/notifications.repository';
import { NotificationService } from './modules/notifications/notifications.service';
import { InventoryService } from './modules/materials/inventory.service';
import { createMaterialController } from './modules/materials/materials.controller';
import {
  MaterialRepository,
  StockMovementRepository,
} from './modules/materials/materials.repository';
import { MaterialService } from './modules/materials/materials.service';
import { registerRealtimePublisher } from './realtime/realtime-publisher';
import { SocketGateway } from './realtime/socket-gateway';
import { MongoSequenceGenerator } from './database/mongo-sequence-generator';
import { DbProjectAccess } from './modules/projects/project-access';
import type { ContractorAssignmentLookup } from './modules/projects/project-access';
import { MilestoneApprovalHandler } from './modules/projects/milestone-approval.handler';
import { MilestoneCompletionService } from './modules/projects/milestone-completion.service';
import { PlanService } from './modules/projects/plan.service';
import { createProjectController } from './modules/projects/projects.controller';
import {
  MilestoneRepository,
  PhaseRepository,
  ProjectRepository,
} from './modules/projects/projects.repository';
import { ProjectService } from './modules/projects/projects.service';
import { registerCommentCleanup } from './modules/tasks/comment-cleanup.subscriber';
import { CommentService } from './modules/tasks/comments.service';
import { TaskPolicy } from './modules/tasks/task-policy';
import { createTaskController } from './modules/tasks/tasks.controller';
import { CommentRepository, TaskRepository } from './modules/tasks/tasks.repository';
import { TaskService } from './modules/tasks/tasks.service';
import { createWorkSessionController } from './modules/tasks/work-sessions.controller';
import { WorkSessionRepository } from './modules/tasks/work-sessions.repository';
import { WorkSessionService } from './modules/tasks/work-sessions.service';
import { createOrganizationController } from './modules/organizations/organizations.controller';
import { OrganizationRepository } from './modules/organizations/organizations.repository';
import { OrganizationService } from './modules/organizations/organizations.service';
import { createRoleController } from './modules/roles/roles.controller';
import { RoleService } from './modules/roles/roles.service';
import { createUserController } from './modules/users/users.controller';
import { UserService } from './modules/users/users.service';
import { AuthService } from './modules/auth/auth.service';
import { PermissionResolver } from './modules/auth/permission-resolver';
import { RefreshTokenStore } from './modules/auth/refresh-token-store';
import { RoleRepository } from './modules/roles/roles.repository';
import { UserRepository } from './modules/users/users.repository';
import { PlatformStatsRepository } from './modules/platform/platform-stats.repository';
import { PlatformService } from './modules/platform/platform.service';
import { createPlatformController } from './modules/platform/platform.controller';

export interface ContainerOverrides {
  storage?: StoragePort;
  assignments?: ContractorAssignmentLookup;
  bus?: EventBus;
  clock?: Clock;
  hasher?: PasswordHasher;
}

/**
 * Composition root: the only place where concrete classes are chosen and wired together.
 * Everything else receives its collaborators through constructors.
 */
export function buildContainer(env: Env, overrides: ContainerOverrides = {}) {
  const clock = overrides.clock ?? systemClock;
  const bus = overrides.bus ?? new InMemoryEventBus();
  const hasher = overrides.hasher ?? new BcryptHasher();

  const users = new UserRepository();
  const roles = new RoleRepository();
  const organizations = new OrganizationRepository();
  const projects = new ProjectRepository();
  const phases = new PhaseRepository();
  const milestones = new MilestoneRepository();
  const sequences = new MongoSequenceGenerator();
  const contractorRepository = new ContractorRepository();
  const assignmentRepository = new AssignmentRepository();
  const progressRepository = new ProgressRepository();
  const invoiceRepository = new InvoiceRepository();
  const assignmentLookup = overrides.assignments ?? new AssignmentLookup(assignmentRepository);
  const projectAccess = new DbProjectAccess(projects, assignmentLookup);
  const taskRepository = new TaskRepository();
  const workSessionRepository = new WorkSessionRepository();
  const commentRepository = new CommentRepository();
  const auditRepository = new AuditRepository();
  const notificationRepository = new NotificationRepository();
  const materialRepository = new MaterialRepository();
  const movementRepository = new StockMovementRepository();
  const approvalRepository = new ApprovalRepository();
  const workflowRepository = new ApprovalWorkflowRepository();
  const materialRequestRepository = new MaterialRequestRepository();
  const expenseRepository = new ExpenseRepository();

  const accessTokens = new AccessTokenService(env.JWT_ACCESS_SECRET, env.ACCESS_TOKEN_TTL);
  const refreshTokens = new RefreshTokenStore(env.REFRESH_TOKEN_TTL_DAYS, clock);
  const permissionResolver = new PermissionResolver(roles);
  const roleService = new RoleService(roles, users);
  const organizationService = new OrganizationService(organizations, roleService, users, hasher);
  const passwordSetup = new PasswordSetup(users, hasher, clock);
  const projectService = new ProjectService(
    projects,
    users,
    milestones,
    projectAccess,
    sequences,
    bus,
  );
  const planService = new PlanService(projects, phases, milestones, projectAccess, bus);
  const taskService = new TaskService(
    taskRepository,
    milestones,
    projects,
    users,
    projectAccess,
    assignmentLookup,
    new TaskPolicy(),
    bus,
    clock,
    workSessionRepository,
  );
  const workSessionService = new WorkSessionService(
    workSessionRepository,
    taskService,
    projects,
    bus,
    clock,
  );
  const commentService = new CommentService(commentRepository, taskService, bus);

  const inventoryService = new InventoryService(materialRepository, movementRepository, bus);
  const materialService = new MaterialService(
    materialRepository,
    movementRepository,
    inventoryService,
    bus,
  );
  const expenseRecorder = new MongoExpenseRecorder(expenseRepository);

  // Approvals: one engine, and one handler per kind of thing that can be approved.
  const workflowProvider = new WorkflowProvider(workflowRepository, roles);
  const handlerRegistry = new ApprovalHandlerRegistry();
  const approvalEngine = new ApprovalEngine(
    approvalRepository,
    workflowProvider,
    handlerRegistry,
    projectAccess,
    bus,
    clock,
  );
  handlerRegistry.register(
    new MaterialRequestApprovalHandler(materialRequestRepository, inventoryService, bus, clock),
  );
  handlerRegistry.register(new MilestoneApprovalHandler(milestones, bus, clock));
  const milestoneCompletionService = new MilestoneCompletionService(
    milestones,
    taskRepository,
    approvalEngine,
    projectAccess,
    bus,
  );
  const approvalService = new ApprovalService(approvalRepository, projectAccess, workflowProvider);
  const materialRequestService = new MaterialRequestService(
    // The tasks module answers "may this user see this task?" (contractors: only their own).
    { getVisibleTask: (user, taskId) => taskService.get(user, taskId) },
    materialRequestRepository,
    materialRepository,
    projects,
    inventoryService,
    approvalEngine,
    expenseRecorder,
    projectAccess,
    bus,
    clock,
  );
  const contractorPolicy = new ContractorPolicy();
  const contractorService = new ContractorService(
    contractorRepository,
    users,
    roles,
    hasher,
    passwordSetup,
    contractorPolicy,
    bus,
  );
  // Created after the contractors module: a Contractor-role user gets their profile through it.
  const userService = new UserService(users, roles, hasher, passwordSetup, contractorService);
  const assignmentService = new AssignmentService(
    assignmentRepository,
    contractorRepository,
    progressRepository,
    projects,
    projectAccess,
    contractorPolicy,
    bus,
  );
  const invoiceCost = new InvoiceCost(assignmentRepository, invoiceRepository);
  handlerRegistry.register(new InvoiceApprovalHandler(invoiceRepository, invoiceCost, bus));
  const invoiceService = new InvoiceService(
    taskRepository,
    invoiceRepository,
    assignmentRepository,
    invoiceCost,
    approvalEngine,
    expenseRecorder,
    projectAccess,
    contractorPolicy,
    sequences,
    bus,
    clock,
  );
  const budgetService = new BudgetService(expenseRepository, projects, projectAccess, bus);
  const storage = overrides.storage ?? new LocalDiskStorage(env.UPLOAD_DIR);
  const documentRepository = new DocumentRepository();
  const documentService = new DocumentService(
    documentRepository,
    taskRepository,
    storage,
    new FileValidator(),
    new DocumentPolicy(),
    projectAccess,
    bus,
  );
  const dashboardService = new DashboardService(
    new DashboardQueries(
      taskRepository,
      milestones,
      expenseRepository,
      materialRequestRepository,
      assignmentRepository,
    ),
    projects,
    projectAccess,
    clock,
  );
  const auditService = new AuditService(auditRepository, projectAccess);
  const notificationService = new NotificationService(notificationRepository, bus, clock);
  const deadlineScanner = new DeadlineScanner(notificationService, clock);

  // Event subscribers: side effects that react to what services announce.
  registerAuditSubscriber(bus, auditRepository, users);
  registerNotificationRules(bus, notificationService, [
    ...coreNotificationRules,
    ...buildApprovalNotificationRules(new ApproverResolver(users, projects)),
    ...buildContractorNotificationRules(projects, contractorRepository),
  ]);
  registerCommentCleanup(bus, commentRepository);
  registerDocumentCleanup(bus, documentService);

  // Realtime: the gateway is attached to the HTTP server later (main.ts or a test).
  const gateway = new SocketGateway(accessTokens, projectAccess, env.CORS_ORIGIN.split(','));
  registerRealtimePublisher(bus, gateway);
  const authService = new AuthService(
    users,
    hasher,
    permissionResolver,
    accessTokens,
    refreshTokens,
    organizationService,
  );
  const platformService = new PlatformService(new PlatformStatsRepository());

  return {
    env,
    clock,
    bus,
    hasher,
    storage,
    repositories: {
      users,
      roles,
      organizations,
      projects,
      phases,
      milestones,
      tasks: taskRepository,
      workSessions: workSessionRepository,
      comments: commentRepository,
      audit: auditRepository,
      notifications: notificationRepository,
      materials: materialRepository,
      movements: movementRepository,
      approvals: approvalRepository,
      materialRequests: materialRequestRepository,
      expenses: expenseRepository,
      documents: documentRepository,
      contractors: contractorRepository,
      assignments: assignmentRepository,
      progress: progressRepository,
      invoices: invoiceRepository,
    },
    services: {
      auth: authService,
      permissionResolver,
      organizations: organizationService,
      roles: roleService,
      users: userService,
      projects: projectService,
      plan: planService,
      tasks: taskService,
      comments: commentService,
      audit: auditService,
      inventory: inventoryService,
      materials: materialService,
      approvals: approvalService,
      approvalEngine,
      materialRequests: materialRequestService,
      contractors: contractorService,
      assignments: assignmentService,
      invoices: invoiceService,
      budget: budgetService,
      dashboard: dashboardService,
      documents: documentService,
      notifications: notificationService,
      deadlineScanner,
      projectAccess,
      milestoneCompletion: milestoneCompletionService,
    },
    infrastructure: { accessTokens, refreshTokens, gateway },
    controllers: {
      auth: createAuthController(authService, passwordSetup),
      organizations: createOrganizationController(organizationService),
      roles: createRoleController(roleService),
      users: createUserController(userService),
      projects: createProjectController(projectService, planService, milestoneCompletionService),
      workSessions: createWorkSessionController(workSessionService),
      tasks: createTaskController(taskService, commentService),
      audit: createAuditController(auditService),
      materials: createMaterialController(materialService),
      approvals: createApprovalController(approvalService, approvalEngine),
      materialRequests: createMaterialRequestController(materialRequestService),
      contractors: createContractorController(contractorService, assignmentService),
      invoices: createInvoiceController(invoiceService),
      budget: createBudgetController(budgetService),
      dashboard: createDashboardController(dashboardService),
      documents: createDocumentController(documentService),
      notifications: createNotificationController(notificationService),
      platform: createPlatformController(platformService),
    },
  };
}

export type Container = ReturnType<typeof buildContainer>;
