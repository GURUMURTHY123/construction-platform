import type { PhaseTemplate, ProjectKind } from '../seed-types';

/** The phases, milestones and tasks each kind of project is made of. */
export const PLAN_TEMPLATES: Record<ProjectKind, PhaseTemplate[]> = {
  BUILDING: [
    {
      name: 'Site preparation and foundation',
      milestones: ['Site handed over and fenced', 'Foundation slab cast'],
      tasks: [
        { title: 'Set up site office and hoarding', trade: null, priority: 'MEDIUM' },
        { title: 'Excavate basement and foundation pits', trade: 'Excavation', priority: 'HIGH' },
        {
          title: 'Bind and fix foundation reinforcement',
          trade: 'Steel fabrication',
          priority: 'HIGH',
        },
        { title: 'Cast and cure raft foundation', trade: 'Masonry', priority: 'URGENT' },
        {
          title: 'Weekly safety induction for new workers',
          trade: null,
          priority: 'LOW',
          unlinked: true,
        },
      ],
    },
    {
      name: 'Superstructure',
      milestones: ['Columns and first slab complete', 'Superstructure topped out'],
      tasks: [
        {
          title: 'Erect column shuttering and reinforcement',
          trade: 'Carpentry',
          priority: 'HIGH',
        },
        { title: 'Cast columns and first floor slab', trade: 'Masonry', priority: 'HIGH' },
        { title: 'Build block masonry for external walls', trade: 'Masonry', priority: 'MEDIUM' },
        {
          title: 'Fabricate and install staircase steelwork',
          trade: 'Steel fabrication',
          priority: 'MEDIUM',
        },
        {
          title: 'Monthly structural quality audit',
          trade: null,
          priority: 'LOW',
          unlinked: true,
        },
      ],
    },
    {
      name: 'MEP and services',
      milestones: [
        'Electrical first fix complete',
        'Plumbing and HVAC tested',
        'Services handed over to finishing',
      ],
      tasks: [
        { title: 'Lay electrical conduits and cable trays', trade: 'Electrical', priority: 'HIGH' },
        { title: 'Install water supply and drainage lines', trade: 'Plumbing', priority: 'HIGH' },
        {
          title: 'Install HVAC ducting and chilled water pipes',
          trade: 'HVAC',
          priority: 'MEDIUM',
        },
        { title: 'Pressure test plumbing and fire lines', trade: 'Plumbing', priority: 'URGENT' },
        {
          title: 'Run the services clash review meeting',
          trade: null,
          priority: 'LOW',
          unlinked: true,
        },
      ],
    },
    {
      name: 'Finishing and handover',
      milestones: ['Interiors finished', 'Snag list closed'],
      tasks: [
        { title: 'Install aluminium windows and glazing', trade: 'Glazing', priority: 'MEDIUM' },
        { title: 'Paint walls and ceilings (two coats)', trade: 'Painting', priority: 'MEDIUM' },
        { title: 'Fit doors, wardrobes and cabinetry', trade: 'Carpentry', priority: 'MEDIUM' },
        {
          title: 'Install roof waterproofing and terrace tiling',
          trade: 'Roofing',
          priority: 'HIGH',
        },
        {
          title: 'Prepare handover documents and as-built drawings',
          trade: null,
          priority: 'LOW',
          unlinked: true,
        },
      ],
    },
  ],
  INFRASTRUCTURE: [
    {
      name: 'Survey and earthwork',
      milestones: ['Alignment approved by the authority', 'Earthwork to formation level'],
      tasks: [
        { title: 'Complete topographic survey and staking', trade: null, priority: 'HIGH' },
        { title: 'Clear vegetation and strip topsoil', trade: 'Excavation', priority: 'MEDIUM' },
        { title: 'Cut and fill to formation level', trade: 'Excavation', priority: 'HIGH' },
        {
          title: 'Weekly traffic management plan review',
          trade: null,
          priority: 'LOW',
          unlinked: true,
        },
      ],
    },
    {
      name: 'Drainage and sub-base',
      milestones: ['Culverts installed', 'Sub-base compacted'],
      tasks: [
        { title: 'Lay stormwater drains and culverts', trade: 'Plumbing', priority: 'HIGH' },
        { title: 'Construct masonry headwalls', trade: 'Masonry', priority: 'MEDIUM' },
        {
          title: 'Fabricate and place culvert reinforcement',
          trade: 'Steel fabrication',
          priority: 'MEDIUM',
        },
        {
          title: 'Spread and compact granular sub-base',
          trade: 'Excavation',
          priority: 'HIGH',
        },
      ],
    },
    {
      name: 'Surfacing and utilities',
      milestones: ['Surfacing complete', 'Utilities energised and road opened'],
      tasks: [
        { title: 'Lay kerb stones and surfacing course', trade: 'Masonry', priority: 'HIGH' },
        {
          title: 'Install street lighting poles and cabling',
          trade: 'Electrical',
          priority: 'MEDIUM',
        },
        { title: 'Paint road markings and crash barriers', trade: 'Painting', priority: 'LOW' },
        {
          title: 'Hold the final inspection with the authority',
          trade: null,
          priority: 'HIGH',
          unlinked: true,
        },
      ],
    },
  ],
  INDUSTRIAL: [
    {
      name: 'Groundwork and foundations',
      milestones: ['Ground improved and levelled', 'Column foundations cast'],
      tasks: [
        { title: 'Excavate pits for column foundations', trade: 'Excavation', priority: 'HIGH' },
        {
          title: 'Fabricate anchor bolt cages',
          trade: 'Steel fabrication',
          priority: 'HIGH',
        },
        { title: 'Cast pedestals and plinth beam', trade: 'Masonry', priority: 'MEDIUM' },
        {
          title: 'Review the geotechnical report with the consultant',
          trade: null,
          priority: 'MEDIUM',
          unlinked: true,
        },
      ],
    },
    {
      name: 'Steel frame and envelope',
      milestones: ['Primary steel frame erected', 'Roof and cladding sealed'],
      tasks: [
        {
          title: 'Erect primary steel columns and rafters',
          trade: 'Steel fabrication',
          priority: 'URGENT',
        },
        { title: 'Install purlins and roof sheeting', trade: 'Roofing', priority: 'HIGH' },
        {
          title: 'Fix wall cladding and glazed skylights',
          trade: 'Glazing',
          priority: 'MEDIUM',
        },
        {
          title: 'Arrange crane and lifting permits',
          trade: null,
          priority: 'MEDIUM',
          unlinked: true,
        },
      ],
    },
    {
      name: 'Services and commissioning',
      milestones: ['Power and utilities connected', 'Plant ready for commissioning'],
      tasks: [
        {
          title: 'Install main distribution board and cabling',
          trade: 'Electrical',
          priority: 'HIGH',
        },
        { title: 'Install ventilation and extraction units', trade: 'HVAC', priority: 'MEDIUM' },
        {
          title: 'Lay compressed air and process water lines',
          trade: 'Plumbing',
          priority: 'MEDIUM',
        },
        { title: 'Epoxy-coat the warehouse floor', trade: 'Painting', priority: 'LOW' },
      ],
    },
  ],
  RENOVATION: [
    {
      name: 'Strip-out and survey',
      milestones: ['Strip-out complete', 'Structural survey signed off'],
      tasks: [
        {
          title: 'Strip out old partitions and false ceilings',
          trade: 'Carpentry',
          priority: 'MEDIUM',
        },
        { title: 'Remove obsolete wiring and fixtures', trade: 'Electrical', priority: 'MEDIUM' },
        {
          title: 'Commission the structural survey and report',
          trade: null,
          priority: 'HIGH',
          unlinked: true,
        },
        { title: 'Repair cracked walls and spalled concrete', trade: 'Masonry', priority: 'HIGH' },
      ],
    },
    {
      name: 'Rebuild and services',
      milestones: ['New services roughed in', 'Partitions and ceilings closed'],
      tasks: [
        { title: 'Install new water and drainage lines', trade: 'Plumbing', priority: 'HIGH' },
        {
          title: 'Install air-conditioning units and ducting',
          trade: 'HVAC',
          priority: 'MEDIUM',
        },
        { title: 'Fit new partitions and false ceiling', trade: 'Carpentry', priority: 'MEDIUM' },
        { title: 'Install new window frames and glazing', trade: 'Glazing', priority: 'MEDIUM' },
      ],
    },
    {
      name: 'Finishes and reopening',
      milestones: ['Finishes complete', 'Building reopened to occupants'],
      tasks: [
        { title: 'Paint interiors and facade', trade: 'Painting', priority: 'MEDIUM' },
        { title: 'Replace roof waterproofing', trade: 'Roofing', priority: 'HIGH' },
        { title: 'Install light fittings and test circuits', trade: 'Electrical', priority: 'LOW' },
        {
          title: 'Conduct the fire safety inspection',
          trade: null,
          priority: 'URGENT',
          unlinked: true,
        },
      ],
    },
  ],
};
