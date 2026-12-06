const metaClient = require('./metaWhatsAppClient');

/**
 * Standard Placement WhatsApp Templates (Meta pre-approved structure for campus recruitment).
 * These serve as reference and local fallback when Meta API is not yet connected or querying offline.
 */
const STANDARD_PLACEMENT_TEMPLATES = [
  {
    name: 'placement_drive_announcement',
    language: 'en_US',
    category: 'UTILITY',
    status: 'APPROVED',
    body: 'Hello {{1}},\n\nA new campus placement drive by {{2}} for the role of {{3}} is now open. Drive date: {{4}}.\n\nPlease check eligibility and register on the placement portal before {{5}}.\n\nRegards,\nTraining and Placement Cell',
    parameters: [
      { key: '1', label: 'Student Name', sample: 'Rahul Sharma', defaultField: 'name' },
      { key: '2', label: 'Company Name', sample: 'Infosys', defaultField: 'company' },
      { key: '3', label: 'Job Role', sample: 'Systems Engineer', defaultField: 'role' },
      { key: '4', label: 'Drive Date', sample: '15 Oct 2026', defaultField: 'driveDate' },
      { key: '5', label: 'Registration Deadline', sample: '10 Oct 2026', defaultField: 'deadline' },
    ],
  },
  {
    name: 'placement_round_shortlist',
    language: 'en_US',
    category: 'UTILITY',
    status: 'APPROVED',
    body: 'Hello {{1}},\n\nYou have been shortlisted for {{2}}.\n\nYour next round ({{3}}) is scheduled for {{4}} at {{5}}.\n\nPlease check the Placement portal for further details and instructions.\n\nRegards,\nTraining and Placement Cell',
    parameters: [
      { key: '1', label: 'Student Name', sample: 'Rahul Sharma', defaultField: 'name' },
      { key: '2', label: 'Company Name', sample: 'Tata Consultancy Services', defaultField: 'company' },
      { key: '3', label: 'Next Round', sample: 'Technical Interview', defaultField: 'round' },
      { key: '4', label: 'Date', sample: '16 Oct 2026', defaultField: 'date' },
      { key: '5', label: 'Time & Venue', sample: '10:00 AM, Seminar Hall B', defaultField: 'venue' },
    ],
  },
  {
    name: 'placement_room_allocation',
    language: 'en_US',
    category: 'UTILITY',
    status: 'APPROVED',
    body: 'Hello {{1}},\n\nYour seating allocation for the {{2}} drive is ready:\nRoom: {{3}}\nSeat Number: {{4}}\nReporting Time: {{5}}\n\nPlease carry your college ID and QR Pass.\n\nPlacement Office',
    parameters: [
      { key: '1', label: 'Student Name', sample: 'Rahul Sharma', defaultField: 'name' },
      { key: '2', label: 'Company & Drive', sample: 'Wipro Campus Drive', defaultField: 'company' },
      { key: '3', label: 'Room / Lab', sample: 'Lab 3, CS Block', defaultField: 'room' },
      { key: '4', label: 'Seat Number', sample: 'L3-24', defaultField: 'seat' },
      { key: '5', label: 'Reporting Time', sample: '09:00 AM', defaultField: 'time' },
    ],
  },
  {
    name: 'placement_final_selection',
    language: 'en_US',
    category: 'UTILITY',
    status: 'APPROVED',
    body: 'Hearty Congratulations {{1}}! 🎉\n\nYou have been selected by {{2}} for the position of {{3}} with an annual package of {{4}}.\n\nPlease view your offer details and confirm your response on the Placement portal.\n\nTraining & Placement Cell',
    parameters: [
      { key: '1', label: 'Student Name', sample: 'Rahul Sharma', defaultField: 'name' },
      { key: '2', label: 'Company Name', sample: 'Accenture', defaultField: 'company' },
      { key: '3', label: 'Designation / Role', sample: 'Associate Software Engineer', defaultField: 'role' },
      { key: '4', label: 'Annual Package', sample: '6.5 LPA', defaultField: 'ctc' },
    ],
  },
  {
    name: 'placement_general_update',
    language: 'en_US',
    category: 'UTILITY',
    status: 'APPROVED',
    body: 'Hello {{1}},\n\nImportant update regarding {{2}}: {{3}}.\n\nPlease log in to the placement portal for full instructions.\n\nRegards,\nPlacement Team',
    parameters: [
      { key: '1', label: 'Student Name', sample: 'Rahul Sharma', defaultField: 'name' },
      { key: '2', label: 'Topic / Drive', sample: 'Cognizant Drive Schedule', defaultField: 'topic' },
      { key: '3', label: 'Update Details', sample: 'Reporting time moved to 10:30 AM', defaultField: 'details' },
    ],
  },
];

/**
 * Extracts {{1}}, {{2}} placeholders from text.
 */
function extractPlaceholders(text) {
  if (!text) return [];
  const matches = [...String(text).matchAll(/\{\{(\d+)\}\}/g)];
  return [...new Set(matches.map((m) => m[1]))].sort((a, b) => Number(a) - Number(b));
}

/**
 * Retrieves templates from Meta WABA or falls back to standard approved templates.
 */
async function getApprovedTemplates() {
  const remote = await metaClient.getTemplates();
  if (remote.configured && remote.templates && remote.templates.length > 0) {
    // Map Meta API template format to normalized view
    const formatted = remote.templates.map((tpl) => {
      const bodyComp = (tpl.components || []).find((c) => c.type === 'BODY') || {};
      const headerComp = (tpl.components || []).find((c) => c.type === 'HEADER');
      const footerComp = (tpl.components || []).find((c) => c.type === 'FOOTER');
      const placeholders = extractPlaceholders(bodyComp.text || '');

      return {
        id: tpl.id,
        name: tpl.name,
        language: tpl.language,
        category: tpl.category,
        status: tpl.status,
        body: bodyComp.text || '',
        header: headerComp?.text || null,
        footer: footerComp?.text || null,
        components: tpl.components,
        placeholders,
        isCustomMeta: true,
      };
    });

    return {
      source: 'meta',
      templates: formatted,
      count: formatted.length,
    };
  }

  // Fallback to standard placement templates
  return {
    source: 'standard_library',
    templates: STANDARD_PLACEMENT_TEMPLATES.map((tpl) => ({
      ...tpl,
      placeholders: extractPlaceholders(tpl.body),
      isStandardLibrary: true,
    })),
    count: STANDARD_PLACEMENT_TEMPLATES.length,
    note: remote.reason || 'Meta templates unavailable; displaying standard pre-approved templates.',
  };
}

/**
 * Renders a preview of a template with provided parameter mappings and sample student data.
 */
function renderTemplatePreview({ template, parameterValues = {}, sampleStudent = {} }) {
  if (!template) return '';
  const body = template.body || '';
  const studentName = [sampleStudent.firstName, sampleStudent.lastName].filter(Boolean).join(' ') || sampleStudent.name || 'Rahul Sharma';

  let rendered = body;
  const placeholders = template.placeholders || extractPlaceholders(body);

  for (const p of placeholders) {
    let val = parameterValues[p];
    if (!val || val === '') {
      if (p === '1') val = studentName;
      else if (p === '2') val = sampleStudent.company || 'Infosys';
      else if (p === '3') val = sampleStudent.role || 'Systems Engineer';
      else if (p === '4') val = sampleStudent.date || '15 Oct 2026';
      else val = `[Var {{${p}}}]`;
    }
    rendered = rendered.replaceAll(`{{${p}}}`, val);
  }

  return rendered;
}

/**
 * Builds Meta Cloud API template components payload for a specific student.
 */
function buildTemplateComponents({ template, parameterValues = {}, student = {}, vars = {} }) {
  const bodyText = template.body || '';
  const placeholders = template.placeholders || extractPlaceholders(bodyText);
  if (!placeholders.length) return [];

  const studentName = [student.firstName, student.lastName].filter(Boolean).join(' ') || student.name || 'Student';

  const parameters = placeholders.map((key) => {
    let textVal = parameterValues[key];

    // Evaluate dynamic field bindings if defined
    if (!textVal || textVal === '') {
      if (key === '1') textVal = studentName;
      else if (key === '2') textVal = vars.company || vars.driveName || 'Company';
      else if (key === '3') textVal = vars.role || vars.round || 'Round Details';
      else if (key === '4') textVal = vars.date || vars.deadline || 'Schedule';
      else textVal = vars[key] || '-';
    } else {
      // Replace any internal variables within the parameter value, e.g. {name}, {rollNumber}
      textVal = String(textVal)
        .replaceAll('{name}', studentName)
        .replaceAll('{rollNumber}', student.rollNumber || '')
        .replaceAll('{company}', vars.company || '')
        .replaceAll('{role}', vars.role || '')
        .replaceAll('{ctc}', vars.ctc || '')
        .replaceAll('{date}', vars.date || '');
    }

    return {
      type: 'text',
      text: String(textVal).slice(0, 1024),
    };
  });

  return [
    {
      type: 'body',
      parameters,
    },
  ];
}

module.exports = {
  STANDARD_PLACEMENT_TEMPLATES,
  getApprovedTemplates,
  extractPlaceholders,
  renderTemplatePreview,
  buildTemplateComponents,
};

