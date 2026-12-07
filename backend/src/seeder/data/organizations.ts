import type { ApprovalStage } from '@site/shared';
import type { ContractorSeed, OrganizationSeed } from '../seed-types';
import { APEX_PROJECTS, HARBOR_PROJECTS, SUMMIT_PROJECTS } from './projects';

/** The last two contractors of each organization end up inactive (see seed-contractors.ts). */
const FIRST_INACTIVE_INDEX = 6;

const PROJECT_MANAGER_STAGE: ApprovalStage = {
  label: 'Project Manager review',
  approverRoles: ['PROJECT_MANAGER'],
};
const ADMIN_STAGE: ApprovalStage = {
  label: 'Organization Admin sign-off',
  approverRoles: ['ORG_ADMIN'],
};

/** All names, companies and addresses are invented. Vendor emails use the reserved `.test` domain. */
export const ORGANIZATION_SEEDS: OrganizationSeed[] = [
  {
    slug: 'apex-builders',
    name: 'Apex Builders',
    industry: 'Construction',
    headquarters: 'Pune',
    country: 'India',
    address: '4th Floor, Apex House, Baner Road, Pune - 411045',
    adminName: 'Rohan Deshmukh',
    projectManagers: ['Ananya Kulkarni', 'Vikram Joshi'],
    siteEngineers: ['Siddharth Patil', 'Meera Nair'],
    suppliers: [
      'Shree Ganesh Traders',
      'Western Steel and Cement',
      'Deccan Building Supplies',
      'Sai Hardware Mart',
    ],
    contractors: [
      { name: 'Imran Shaikh', company: 'BrightWire Electricals', trade: 'Electrical' },
      { name: 'Kavita Rao', company: 'FlowRight Plumbing Works', trade: 'Plumbing' },
      { name: 'Prakash Jadhav', company: 'Jadhav Masonry and Sons', trade: 'Masonry' },
      { name: 'Neha Thakur', company: 'Thakur Carpentry Studio', trade: 'Carpentry' },
      { name: 'Arjun Menon', company: 'CoolBreeze HVAC Systems', trade: 'HVAC' },
      { name: 'Sunita Pawar', company: 'ColourCraft Painters', trade: 'Painting' },
      { name: 'Dinesh Gawande', company: 'Gawande Steel Fabricators', trade: 'Steel fabrication' },
      { name: 'Farhan Qureshi', company: 'Qureshi Earthmovers', trade: 'Excavation' },
    ].map(toContractor),
    workflows: [],
    projects: APEX_PROJECTS,
  },
  {
    slug: 'harbor-infra',
    name: 'Harbor Infrastructure',
    industry: 'Infrastructure',
    headquarters: 'Chennai',
    country: 'India',
    address: 'Harbor Towers, Anna Salai, Chennai - 600002',
    adminName: 'Lakshmi Narayanan',
    projectManagers: ['Karthik Subramanian', 'Divya Raghavan'],
    siteEngineers: ['Arvind Krishnan', 'Priya Venkatesh'],
    suppliers: [
      'Coromandel Steel Depot',
      'Marina Cement Agency',
      'Southern Aggregates',
      'Kaveri Hardware',
    ],
    contractors: [
      { name: 'Suresh Babu', company: 'Babu Earthworks', trade: 'Excavation' },
      { name: 'Anitha Selvam', company: 'Selvam Steel Structures', trade: 'Steel fabrication' },
      { name: 'Rajesh Pillai', company: 'Pillai Roofing Solutions', trade: 'Roofing' },
      { name: 'Mohan Das', company: 'Das Electrical Contractors', trade: 'Electrical' },
      { name: 'Fatima Begum', company: 'ClearView Glazing', trade: 'Glazing' },
      { name: 'Gopal Iyer', company: 'Iyer Plumbing and Sanitary', trade: 'Plumbing' },
      { name: 'Deepa Nambiar', company: 'Nambiar Masonry Works', trade: 'Masonry' },
      { name: 'Sekar Murugan', company: 'Murugan Paints', trade: 'Painting' },
    ].map(toContractor),
    // Material requests go through two reviewers here.
    workflows: [{ type: 'MATERIAL_REQUEST', stages: [PROJECT_MANAGER_STAGE, ADMIN_STAGE] }],
    projects: HARBOR_PROJECTS,
  },
  {
    slug: 'summit-constructions',
    name: 'Summit Constructions',
    industry: 'Real estate',
    headquarters: 'Bengaluru',
    country: 'India',
    address: 'Summit Square, Outer Ring Road, Bengaluru - 560103',
    adminName: 'Harpreet Sandhu',
    projectManagers: ['Rahul Khanna', 'Pooja Malhotra'],
    siteEngineers: ['Aman Verma', 'Shreya Kapoor'],
    suppliers: [
      'Himalaya Cement Company',
      'Rajputana Tiles',
      'Northern Steel Corporation',
      'Bharat Electricals Wholesale',
    ],
    contractors: [
      { name: 'Gurpreet Singh', company: 'Singh Glass and Aluminium', trade: 'Glazing' },
      { name: 'Tanvi Mehra', company: 'Mehra HVAC Services', trade: 'HVAC' },
      { name: 'Manish Chauhan', company: 'Chauhan Carpentry Works', trade: 'Carpentry' },
      { name: 'Rekha Bansal', company: 'Bansal Roofing Company', trade: 'Roofing' },
      { name: 'Sanjay Yadav', company: 'Yadav Electrical Services', trade: 'Electrical' },
      { name: 'Alok Tripathi', company: 'Tripathi Painters', trade: 'Painting' },
      { name: 'Jyoti Arora', company: 'Arora Plumbing Solutions', trade: 'Plumbing' },
      { name: 'Vishal Gupta', company: 'Gupta Steelworks', trade: 'Steel fabrication' },
    ].map(toContractor),
    // Milestone sign-off needs the project manager and then the administrator.
    workflows: [{ type: 'MILESTONE_COMPLETION', stages: [PROJECT_MANAGER_STAGE, ADMIN_STAGE] }],
    projects: SUMMIT_PROJECTS,
  },
];

interface ContractorBasics {
  name: string;
  company: string;
  trade: string;
}

/**
 * The first two contractors of each organization get a login (their email is set from the organization
 * slug when they are created); the others get a vendor email on the reserved `.test` domain.
 */
function toContractor(basics: ContractorBasics, index: number): ContractorSeed {
  const handle = basics.name.toLowerCase().replace(/[^a-z]+/g, '.');
  const domain = basics.company.toLowerCase().replace(/[^a-z]+/g, '');
  const hasLogin = index < 2;
  return {
    ...basics,
    hasLogin,
    ...(hasLogin ? {} : { email: `${handle}@${domain}.test` }),
    inactive: index >= FIRST_INACTIVE_INDEX,
  };
}
