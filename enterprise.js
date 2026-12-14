/* AYNTRIA enterprise modules: shared synthetic domain views over the existing Doctor records.
 * Browser persistence and actor labels are demonstration-only, not an authorization boundary.
 */
(() => {
  'use strict';
  const STORE_KEY = 'ayntria-enterprise-demo-v1';
  const BASE_ORG = { id: 'ORG-DEMO-01', name: 'AYNTRIA Synthetic Demo Organization', type: 'Research demo tenant' };
  const adminRoutes = ['overview', 'organizations', 'departments', 'users', 'roles', 'subscriptions', 'integrations', 'system', 'audit'];
  const trustRoutes = ['overview', 'reviews'];
  const routes = [
    '/hospital/overview', '/hospital/flow', '/hospital/beds',
    '/trust/overview', '/trust/reviews', '/admin/' + adminRoutes.join('|')
  ];
  const initialStore = () => ({
    organization: { ...BASE_ORG, country: 'Not configured', city: 'Not configured', contact: 'Not configured', status: 'Active' }, capacities: {}, bedStates: {}, departmentStatus: {}, extraDepartments: [],
    transfers: [], departmentOverrides: {}, dischargeOverrides: {}, localEvents: [], governanceNotes: [], demoUserDepartment: 'Not assigned',
    moduleEntitlements: { 'patient-intelligence': true, 'clinical-research': true, hospital: true, flow: true, trust: true, admin: true, 'clinical-knowledge': true, integrations: true },
    demoUserRole: 'Read-Only Auditor', demoUserStatus: 'Active', plan: 'AYNTRIA ENTERPRISE'
  });
  const load = () => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
      if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return initialStore();
      const base = initialStore(), merged = { ...base, ...saved };
      merged.organization = { ...base.organization, ...(saved.organization && typeof saved.organization === 'object' && !Array.isArray(saved.organization) ? saved.organization : {}) };
      for (const key of ['capacities', 'bedStates', 'departmentStatus', 'departmentOverrides', 'dischargeOverrides']) merged[key] = saved[key] && typeof saved[key] === 'object' && !Array.isArray(saved[key]) ? saved[key] : base[key];
      for (const key of ['extraDepartments', 'transfers', 'localEvents', 'governanceNotes']) merged[key] = Array.isArray(saved[key]) ? saved[key] : base[key];
      merged.moduleEntitlements = { ...base.moduleEntitlements, ...(saved.moduleEntitlements && typeof saved.moduleEntitlements === 'object' && !Array.isArray(saved.moduleEntitlements) ? saved.moduleEntitlements : {}) };
      return merged;
    } catch { return initialStore(); }
  };
  let data = load();
  let serverAudit = null;
  let serverAuditError = '';
  let auditLoading = false;
  const save = () => {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(data)); return true; }
    catch { return false; }
  };
  const departmentsList = () => {
    if (!Array.isArray(departments)) return [];
    for (const name of Array.isArray(data.extraDepartments) ? data.extraDepartments : []) if (name && !departments.includes(name)) departments.push(name);
    return departments;
  };
  const slug = value => String(value).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const bySlug = value => departmentsList().find(name => slug(name) === value) || null;
  const idForDept = name => `DEPT-${slug(name).toUpperCase()}`;
  const escHtml = value => esc(String(value ?? ''));
  const stamp = value => value ? fmtStamp(value) : 'Not recorded';
  const day = value => new Date(value).toISOString().slice(0, 10);
  const activeEncounters = () => encounters.filter(e => e.status === 'Admitted');
  const dischargedEncounters = () => encounters.filter(e => e.status === 'Recently Discharged' && e.dischargeDate);
  const deptFor = item => data.departmentOverrides?.[item.patientId || item.id] || item.departmentId;
  const dateRange = () => state.enterpriseRange || 'All records';
  const withinRange = value => {
    const time = new Date(value).getTime();
    if (!Number.isFinite(time) || time > Date.now()) return false;
    if (dateRange() === 'All records') return true;
    const days = Number(dateRange().split(' ')[0]);
    return Number.isFinite(days) && time >= Date.now() - days * 86400000;
  };
  const admissionsInRange = () => encounters.filter(e => withinRange(e.admissionDate));
  const dischargesInRange = () => dischargedEncounters().filter(e => withinRange(e.dischargeDate));
  const pendingTransfers = () => data.transfers.filter(t => !['Completed', 'Cancelled'].includes(t.status));
  const latestCompletedTransfer = patientId => data.transfers.filter(t => t.patientId === patientId && t.status === 'Completed').sort((a, b) => String(b.completedAt || '').localeCompare(String(a.completedAt || '')))[0];
  const byEncounter = id => encounters.find(e => e.id === id);
  const capacityFor = dept => !Object.prototype.hasOwnProperty.call(data.capacities || {}, dept) || data.capacities[dept] === null ? null : Math.max(0, Math.min(200, Number(data.capacities[dept]) || 0));
  const bedsFor = dept => {
    const capacity = capacityFor(dept) ?? 0;
    const admitted = activeEncounters().filter(e => deptFor(e) === dept).sort((a, b) => a.admissionDate.localeCompare(b.admissionDate));
    return Array.from({ length: capacity }, (_, i) => {
      const id = `BED-${slug(dept).toUpperCase()}-${String(i + 1).padStart(3, '0')}`;
      const encounter = admitted[i] || null;
      const storedStatus = data.bedStates?.[id];
      const status = encounter ? 'Occupied' : (['Available', 'Occupied', 'Reserved', 'Cleaning', 'Maintenance', 'Unavailable'].includes(storedStatus) ? storedStatus : 'Available');
      return { id, department: dept, ward: 'Demo ward · not a real location', encounter,
        status, updatedAt: data.bedStates?.[`${id}:updated`] || null };
    });
  };
  const capacityTotals = () => {
    const configured = departmentsList().map(capacityFor);
    return configured.length && configured.every(value => value !== null) ? configured.reduce((sum, value) => sum + value, 0) : null;
  };
  const allBeds = () => departmentsList().flatMap(bedsFor);
  const countBy = (items, key) => items.reduce((out, item) => { const k = key(item); out[k] = (out[k] || 0) + 1; return out; }, {});
  const losDays = encounter => {
    const start = new Date(`${encounter.admissionDate}T00:00:00Z`).getTime();
    const end = encounter.dischargeDate ? new Date(`${encounter.dischargeDate}T00:00:00Z`).getTime() : Date.now();
    return end >= start ? (end - start) / 86400000 : null;
  };
  const completedStayStats = (records = dischargedEncounters()) => {
    const values = records.map(losDays).filter(Number.isFinite).sort((a, b) => a - b);
    if (!values.length) return null;
    return { count: values.length, average: values.reduce((a, b) => a + b, 0) / values.length,
      median: values.length % 2 ? values[(values.length - 1) / 2] : (values[values.length / 2 - 1] + values[values.length / 2]) / 2 };
  };
  const noteEvent = (type, target, description) => {
    data.localEvents = [{ id: `LOCAL-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type, target, description, at: new Date().toISOString(), source: 'This browser · editable demo journal' }, ...(data.localEvents || [])].slice(0, 200);
    save();
  };
  const actionButton = (label, action, attrs = '', cls = 'button small') => `<button type="button" class="${cls}" data-action="enterprise-${action}" ${attrs}>${label}</button>`;
  const panel = (title, subtitle, content, cls = '') => `<section class="panel ent-panel ${cls}"><div class="panel-head"><div><h2 class="panel-title">${title}</h2><div class="panel-subtitle">${subtitle}</div></div></div>${content}</section>`;
  const stat = (label, value, detail, unavailable = false) => `<article class="panel ent-stat"><span>${escHtml(label)}</span><strong class="${unavailable ? 'ent-unavailable' : ''}">${escHtml(value)}</strong><small>${escHtml(detail)}</small></article>`;
  const safety = () => `<div class="research-footnote">SYNTHETIC RESEARCH DEMO — NOT FOR CLINICAL USE. All current encounter and flow records are fabricated. This workspace is not connected to a real hospital, bed board, EHR, or staffing system.</div>`;
  const moduleLinks = (active, items) => `<nav class="ent-subnav" aria-label="Module pages">${items.map(([label, path]) => `<a class="${active === path ? 'active' : ''}" href="#${path}">${label}</a>`).join('')}</nav>`;
  const heading = (title, sub, actions = '') => head(title, sub, actions);
  const deptPath = dept => `/hospital/departments/${slug(dept)}`;
  const routeTitles = {
    '/hospital/overview': 'AYNTRIA HOSPITAL', '/hospital/flow': 'AYNTRIA FLOW', '/hospital/beds': 'AYNTRIA FLOW · Bed inventory',
    '/trust/overview': 'AYNTRIA TRUST', '/trust/reviews': 'AYNTRIA TRUST · Review log',
    '/admin/overview': 'AYNTRIA ADMIN', '/admin/organizations': 'AYNTRIA ADMIN · Organizations', '/admin/departments': 'AYNTRIA ADMIN · Departments',
    '/admin/users': 'AYNTRIA ADMIN · Users', '/admin/roles': 'AYNTRIA ADMIN · Roles & permissions', '/admin/subscriptions': 'AYNTRIA ADMIN · Subscriptions',
    '/admin/integrations': 'AYNTRIA ADMIN · Integrations', '/admin/system': 'AYNTRIA ADMIN · System health', '/admin/audit': 'AYNTRIA ADMIN · Audit'
  };
  const adminNav = adminRoutes.map(route => [route[0].toUpperCase() + route.slice(1), `/admin/${route}`]);
  const adminSubnav = route => moduleLinks(`/admin/${route}`, adminNav);
  const hospitalSubnav = route => moduleLinks(route, [['Overview', '/hospital/overview'], ['Patient flow', '/hospital/flow'], ['Bed inventory', '/hospital/beds']]);
  const trustSubnav = route => moduleLinks(route, [['Overview', '/trust/overview'], ['Local review notes', '/trust/reviews']]);
  const demoMeta = `<p class="ent-note"><b>Data boundary:</b> one client-side synthetic organization. No authentication, role enforcement, live hospital feed, or independent approval is implemented.</p>`;

  function hospitalOverview() {
    const selectedDept = state.hospitalDepartment || 'All Departments', inScope = item => selectedDept === 'All Departments' || deptFor(item) === selectedDept;
    const active = activeEncounters().filter(inScope), completed = dischargesInRange().filter(inScope), admissions = admissionsInRange().filter(inScope);
    const totalCapacity = selectedDept === 'All Departments' ? capacityTotals() : capacityFor(selectedDept);
    const beds = allBeds().filter(b => selectedDept === 'All Departments' || b.department === selectedDept), occupied = beds.filter(b => b.status === 'Occupied').length;
    const available = beds.filter(b => b.status === 'Available').length;
    const completeCapacity = totalCapacity !== null;
    const operationalCapacity = completeCapacity ? beds.filter(b => ['Occupied', 'Available'].includes(b.status)).length : 0;
    const los = completedStayStats(completed);
    const deptCounts = countBy(activeEncounters(), e => deptFor(e));
    const statMarkup = [
      stat('Active encounters', active.length, 'Admitted synthetic encounters · source: shared encounter records'),
      stat('Current inpatients', active.length, 'Synthetic records marked Admitted; not a live census'),
      stat('Occupied beds', completeCapacity ? occupied : 'Not configured', completeCapacity ? `${occupied} occupied · ${totalCapacity} configured demo beds` : 'Configure capacity for every department to calculate hospital-wide capacity', !completeCapacity),
      stat('Available beds', completeCapacity ? available : 'Not configured', completeCapacity ? 'Configured demo inventory only; not real availability' : 'Complete capacity configuration required; not a real bed board', !completeCapacity),
      stat('Emergency admissions', 'Not recorded', 'The shared encounter data has no emergency-source field', true),
      stat('Discharges', completed.length, `${dateRange()} · completed synthetic encounter records`),
      stat('Average length of stay', los ? `${los.average.toFixed(1)} days` : 'Not available', los ? `${los.count} completed synthetic stays · date-based` : 'No completed stays with valid timestamps', !los),
      stat('Department utilization', operationalCapacity ? `${Math.round(occupied / operationalCapacity * 100)}%` : 'Not calculable', operationalCapacity ? 'Occupied / (occupied + available); reserved and non-operational states excluded' : 'All department capacities must be configured as demo values', !operationalCapacity)
    ].join('');
    const departmentsTable = departmentsList().map(dept => {
      const count = deptCounts[dept] || 0, deptBeds = bedsFor(dept), cap = capacityFor(dept);
      const occ = deptBeds.filter(b => b.status === 'Occupied').length, availableDept = deptBeds.filter(b => b.status === 'Available').length;
      const operationalDept = cap !== null ? deptBeds.filter(b => ['Occupied', 'Available'].includes(b.status)).length : 0;
      const incoming = pendingTransfers().filter(t => t.toDepartment === dept || t.fromDepartment === dept).length;
      const activeStatus = data.departmentStatus?.[dept] || 'Active';
      return `<tr><td><a class="patient-ref" href="#${deptPath(dept)}">${escHtml(dept)}</a><div class="cell-muted">${escHtml(idForDept(dept))} · ${escHtml(activeStatus)} · synthetic</div></td><td>${count}</td><td>${cap === null ? 'Not configured' : cap}</td><td>${cap === null ? '—' : occ}</td><td>${cap === null ? '—' : availableDept}</td><td>${operationalDept ? `${Math.round(occ / operationalDept * 100)}%` : 'Not calculable'}</td><td>${admissions.filter(e => deptFor(e) === dept).length}</td><td>${completed.filter(e => deptFor(e) === dept).length}</td><td>${incoming}</td></tr>`;
    }).join('');
    const activities = departmentsList().filter(dept => selectedDept === 'All Departments' || dept === selectedDept).map(dept => ({ dept, count: deptCounts[dept] || 0 }));
    const maxCount = Math.max(1, ...activities.map(a => a.count));
    const bars = activities.map(a => `<div class="ent-chart-row"><span>${escHtml(a.dept)}</span><div><i style="width:${Math.max(2, a.count / maxCount * 100)}%"></i></div><b>${a.count}</b></div>`).join('');
    const periodMs = dateRange() === 'All records' ? Math.max(1, Date.now() - Math.min(...encounters.map(e => new Date(e.admissionDate).getTime()))) : Number(dateRange().split(' ')[0]) * 86400000;
    const periodStart = Date.now() - periodMs, bucketMs = periodMs / 8;
    const timeline = Array.from({ length: 8 }, (_, i) => {
      const start = periodStart + i * bucketMs, end = start + bucketMs;
      const scopedEncounters = encounters.filter(inScope);
      const admits = scopedEncounters.filter(e => { const t = new Date(e.admissionDate).getTime(); return t >= start && t < end; }).length;
      const scopedDischarges = dischargedEncounters().filter(inScope);
      const discharges = scopedDischarges.filter(e => { const t = new Date(e.dischargeDate).getTime(); return t >= start && t < end; }).length;
      const census = active.concat(scopedDischarges).filter(e => new Date(e.admissionDate).getTime() <= end && (!e.dischargeDate || new Date(e.dischargeDate).getTime() >= end)).length;
      return { label: `${fmtDate(new Date(start), { month: 'short', day: 'numeric' })}–${fmtDate(new Date(end), { month: 'short', day: 'numeric' })}`, admits, discharges, census };
    });
    const seriesMax = Math.max(1, ...timeline.flatMap(x => [x.admits, x.discharges, x.census]));
    const timeChart = timeline.map(x => `<div class="ent-time-row"><time>${x.label}</time><div title="${x.admits} synthetic admissions"><i class="admissions" style="width:${Math.max(x.admits ? 4 : 0, x.admits / seriesMax * 100)}%"></i></div><span>${x.admits}</span><div title="${x.discharges} synthetic discharges"><i class="discharges" style="width:${Math.max(x.discharges ? 4 : 0, x.discharges / seriesMax * 100)}%"></i></div><span>${x.discharges}</span><b>${x.census}</b></div>`).join('');
    const leadDept = activities.slice().sort((a, b) => b.count - a.count)[0];
    const observedInsights = `<div class="ent-availability"><div><span>Highest active synthetic count</span><b>${leadDept?.count ? `${escHtml(leadDept.dept)} · ${leadDept.count}` : 'No active records'}</b></div><div><span>Open transfer requests</span><b>${pendingTransfers().length} browser-local demo item(s)</b></div><div><span>Capacity pressure</span><b>${operationalCapacity ? `${Math.round(occupied / operationalCapacity * 100)}% · occupied / (occupied + available)` : 'Cannot assess · capacity missing for one or more departments'}</b></div><div><span>Workforce and pending administrative tasks</span><b>Not recorded / no connected source</b></div></div>`;
    return `${heading('Hospital Intelligence', 'A unified view of synthetic encounter activity and configured demo resources.', `${actionButton('Export overview', 'export-hospital', '', 'button')}`)}
      ${hospitalSubnav('/hospital/overview')}
      <div class="ent-context"><b>${escHtml(data.organization.name)}</b><span>Demo facility · ${departmentsList().length} departments · updated from bundled synthetic records</span><label>Department <select class="select-control" data-hospital-filter="department"><option>All Departments</option>${departmentsList().map(d => `<option ${selectedDept === d ? 'selected' : ''}>${escHtml(d)}</option>`).join('')}</select></label><label>Reporting window <select class="select-control" data-enterprise-range><option ${dateRange() === '30 days' ? 'selected' : ''}>30 days</option><option ${dateRange() === '90 days' ? 'selected' : ''}>90 days</option><option ${dateRange() === '365 days' ? 'selected' : ''}>365 days</option><option ${dateRange() === 'All records' ? 'selected' : ''}>All records</option></select></label></div>
      <div class="ent-stat-grid">${statMarkup}</div>
      <div class="ent-grid-two">${panel('Active encounters by department', 'Observed admitted synthetic encounter count · no capacity inference', bars, 'ent-chart-panel')}${panel('Operational data availability', 'Observed records versus unavailable sources', `<div class="ent-availability"><div><span>Encounter records</span><b>${encounters.length} synthetic</b></div><div><span>Department capacity</span><b>${totalCapacity === null ? 'Not configured' : `${totalCapacity} demo-configured beds`}</b></div><div><span>Emergency source</span><b>Not connected</b></div><div><span>Live admission / discharge feed</span><b>Not connected</b></div><div><span>Data freshness</span><b>Bundled browser seed</b></div></div>`, 'ent-availability-panel')}</div>
      ${panel('Admissions, discharges & synthetic census', 'Each bucket is derived from admission/discharge dates in the selected range. Census counts encounters spanning the bucket end; it is not a live census or operational feed.', `<div class="ent-time-legend"><span><i class="admissions"></i>Admissions</span><span><i class="discharges"></i>Discharges</span><b>● Census</b></div><div class="ent-time-chart">${timeChart}</div>`, 'ent-time-panel')}
      ${panel('Observed operational patterns', 'Descriptive statistics only · no causal attribution, forecast, staffing inference, or automated operational instruction.', observedInsights)}
      ${panel('Department performance', 'Counts derive from shared patient and encounter records. Capacity remains unavailable until explicitly configured as synthetic demo data.', `<div class="table-scroll"><table class="data-table ent-table"><thead><tr><th>Department</th><th>Active</th><th>Capacity</th><th>Occupied beds</th><th>Available</th><th>Utilization · operational beds</th><th>Admissions · range</th><th>Discharges · range</th><th>Open transfers</th></tr></thead><tbody>${departmentsTable}</tbody></table></div>`, 'ent-table-panel')}
      ${demoMeta}${safety()}`;
  }

  function departmentPage(route) {
    const selectedSlug = route.split('/').pop(), dept = bySlug(selectedSlug);
    if (!dept) return `${heading('Department not found', 'Choose a department from the Hospital Intelligence overview.', linkButton('Hospital overview', '/hospital/overview', 'button small'))}${hospitalSubnav('/hospital/overview')}`;
    const active = activeEncounters().filter(e => deptFor(e) === dept), completed = dischargesInRange().filter(e => deptFor(e) === dept), capacity = capacityFor(dept);
    const deptBeds = bedsFor(dept), occupied = deptBeds.filter(b => b.status === 'Occupied').length;
    const patientRows = active.map(e => { const p = patients.find(x => x.id === e.patientId); return `<tr><td><a class="patient-ref" href="#/doctor/patients/${escHtml(e.patientId)}">${escHtml(e.patientId)}</a></td><td>${escHtml(e.id)}</td><td>${stamp(e.admissionDate)}</td><td>${p ? escHtml(p.monitoringStatus) : '—'}</td><td>Fabricated record</td></tr>`; }).join('');
    return `${heading(escHtml(dept), 'Department detail · linked to the shared synthetic encounter set.', `${linkButton('Hospital overview', '/hospital/overview', 'button small')}`)}${hospitalSubnav('/hospital/overview')}
      <div class="ent-stat-grid ent-stat-grid-four">${stat('Active encounters', active.length, 'Synthetic admitted records')}${stat('Configured capacity', capacity === null ? 'Not configured' : capacity, capacity !== null ? 'User-entered demo bed count' : 'Set only as synthetic demo data', capacity === null)}${stat('Occupied demo beds', capacity === null ? 'Not configured' : occupied, 'Not a live bed board', capacity === null)}${stat('Completed discharges', completed.length, `${dateRange()} · synthetic records`)}</div>
      ${panel('Encounter records', 'Synthetic references only · open an existing Doctor Workspace record for details.', `<div class="table-scroll"><table class="data-table ent-table"><thead><tr><th>Patient reference</th><th>Encounter</th><th>Admission</th><th>Demo monitoring status</th><th>Source</th></tr></thead><tbody>${patientRows || '<tr><td colspan="5">No admitted synthetic records for this department.</td></tr>'}</tbody></table></div>`)}${panel('Capacity definition', 'This workspace does not contain real hospital capacity data.', `<p class="ent-note">${capacity !== null ? `${capacity} beds were explicitly configured as a local synthetic demo inventory in AYNTRIA ADMIN. This does not represent a real facility.` : 'No capacity value is stored. To explore the bed inventory, configure a clearly labeled synthetic demo capacity in AYNTRIA ADMIN → Departments.'}</p><a class="button small" href="#/admin/departments">Open department configuration</a>`)}${safety()}`;
  }

  function flowOverview() {
    const allActive = activeEncounters(), flowDept = state.flowDepartment || 'All Departments', flowEncounterStatus = state.flowEncounterStatus || 'All statuses', flowTransferStatus = state.flowTransferStatus || 'All statuses', flowEventType = state.flowEventType || 'All recorded activity', flowQuery = String(state.flowQuery || '').trim().toLowerCase();
    const matchesQuery = item => !flowQuery || `${item.patientId || ''} ${item.id || ''} ${item.encounterId || ''} ${item.departmentId || ''} ${item.fromDepartment || ''} ${item.toDepartment || ''}`.toLowerCase().includes(flowQuery);
    const inDept = e => flowDept === 'All Departments' || deptFor(e) === flowDept;
    const active = allActive.filter(inDept), discharged = dischargesInRange().filter(inDept), admitted = admissionsInRange().filter(inDept);
    const completedLos = completedStayStats(discharged);
    const activeDurations = active.map(losDays).filter(Number.isFinite);
    const avgActiveStay = activeDurations.length ? activeDurations.reduce((a, b) => a + b, 0) / activeDurations.length : null;
    const transfers = data.transfers.slice().filter(t => matchesQuery(t) && (flowEventType === 'All recorded activity' || flowEventType === 'Transfers') && (flowDept === 'All Departments' || t.fromDepartment === flowDept || t.toDepartment === flowDept) && (flowTransferStatus === 'All statuses' || t.status === flowTransferStatus) && withinRange(t.requestedAt)).sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
    const visibleActive = flowEncounterStatus === 'Recently Discharged' ? [] : active.filter(matchesQuery);
    const visibleAdmitted = flowEncounterStatus === 'Recently Discharged' || flowEventType === 'Discharges' || flowEventType === 'Transfers' ? [] : admitted.filter(e => matchesQuery(e) && (flowEncounterStatus === 'All statuses' || e.status === flowEncounterStatus));
    const visibleDischarged = flowEncounterStatus === 'Admitted' || flowEventType === 'Admissions' || flowEventType === 'Transfers' ? [] : discharged.filter(e => matchesQuery(e) && (flowEncounterStatus === 'All statuses' || e.status === flowEncounterStatus));
    const currentCount = countBy(active, e => deptFor(e));
    const movement = departmentsList().map(dept => `<div class="ent-flow-node"><b>${escHtml(dept)}</b><strong>${currentCount[dept] || 0}</strong><span>admitted synthetic encounters</span></div>`).join('<div class="ent-flow-arrow" aria-hidden="true">→</div>');
    const transferRows = transfers.map(t => `<tr><td>${escHtml(t.id)}</td><td><a class="patient-ref" href="#/doctor/patients/${escHtml(t.patientId)}">${escHtml(t.patientId)}</a><div class="cell-muted">${escHtml(t.encounterId)}</div></td><td>${escHtml(t.fromDepartment)} → ${escHtml(t.toDepartment)}</td><td>${escHtml(t.status)}</td><td>${stamp(t.requestedAt)}</td><td>${t.completedAt ? stamp(t.completedAt) : 'Not completed'}</td><td>${escHtml(t.actor || 'Not recorded')} · unauthenticated</td><td>${t.status === 'Requested' ? actionButton('Approve', 'transfer-status', `data-transfer="${escHtml(t.id)}" data-next="Approved"`) : t.status === 'Approved' ? actionButton('Start', 'transfer-status', `data-transfer="${escHtml(t.id)}" data-next="In Progress"`) : t.status === 'In Progress' ? actionButton('Complete', 'transfer-status', `data-transfer="${escHtml(t.id)}" data-next="Completed"`) : '—'} ${!['Completed', 'Cancelled'].includes(t.status) ? actionButton('Cancel', 'transfer-status', `data-transfer="${escHtml(t.id)}" data-next="Cancelled"`) : ''}</td></tr>`).join('');
    const recentAdmissions = visibleAdmitted.slice().sort((a, b) => b.admissionDate.localeCompare(a.admissionDate)).slice(0, 6).map(e => `<div class="ent-list-row"><a class="patient-ref" href="#/doctor/patients/${escHtml(e.patientId)}">${escHtml(e.patientId)}</a><span>${escHtml(deptFor(e))}</span><time>${stamp(e.admissionDate)}</time></div>`).join('');
    const recentDischarges = visibleDischarged.slice().sort((a, b) => b.dischargeDate.localeCompare(a.dischargeDate)).map(e => `<div class="ent-list-row"><a class="patient-ref" href="#/doctor/patients/${escHtml(e.patientId)}">${escHtml(e.patientId)}</a><span>${escHtml(deptFor(e))}</span><time>${stamp(e.dischargeDate)}</time></div>`).join('');
    const patientOptions = allActive.map(e => `<option value="${escHtml(e.patientId)}">${escHtml(e.patientId)} · ${escHtml(deptFor(e))} · ${escHtml(e.id)}</option>`).join('');
    const deptOptions = departmentsList().map(d => `<option value="${escHtml(d)}">${escHtml(d)}</option>`).join('');
    const activeWork = data.transfers.filter(t => !['Completed', 'Cancelled'].includes(t.status)).length;
    const dischargeRows = visibleActive.map(e => `<tr><td><a class="patient-ref" href="#/doctor/patients/${escHtml(e.patientId)}">${escHtml(e.patientId)}</a></td><td>${escHtml(e.id)}</td><td>${escHtml(deptFor(e))}</td><td>${stamp(e.admissionDate)}</td><td>${Number.isFinite(losDays(e)) ? `${losDays(e).toFixed(1)} days elapsed` : 'Not available'}</td><td>${actionButton('Mark demo discharged', 'discharge-encounter', `data-encounter="${escHtml(e.id)}"`, 'button small')}</td></tr>`).join('');
    const journey = visibleActive.slice(0, 5).map(e => { const p = patients.find(x => x.id === e.patientId); const events = p?.events?.slice().sort((a, b) => b.at.localeCompare(a.at)).slice(0, 2) || []; return `<article class="ent-journey"><div><a class="patient-ref" href="#/doctor/patients/${escHtml(e.patientId)}">${escHtml(e.patientId)}</a><span>${escHtml(e.id)} · ${escHtml(deptFor(e))}</span></div><ol>${events.map(ev => `<li><b>${escHtml(ev.kind)}</b><time>${stamp(ev.at)}</time></li>`).join('')}</ol><small>Only stored synthetic encounter events are shown; no unrecorded pathway steps are inferred.</small></article>`; }).join('');
    return `${heading('Patient Flow', 'Admissions, recorded encounter events, and user-created synthetic transfer requests.', `${actionButton('Export transfers', 'export-flow', '', 'button small')}${linkButton('Bed inventory', '/hospital/beds', 'button small')}`)}${hospitalSubnav('/hospital/flow')}
      <div class="ent-context"><b>${escHtml(data.organization.name)}</b><span>${dateRange()} · all counts refer to fabricated records</span><label>Patient / encounter <input type="search" data-input="enterprise-flow-search" value="${escHtml(flowQuery)}" placeholder="Synthetic reference"></label><label>Event type <select class="select-control" data-flow-filter="event"><option ${flowEventType === 'All recorded activity' ? 'selected' : ''}>All recorded activity</option><option ${flowEventType === 'Admissions' ? 'selected' : ''}>Admissions</option><option ${flowEventType === 'Discharges' ? 'selected' : ''}>Discharges</option><option ${flowEventType === 'Transfers' ? 'selected' : ''}>Transfers</option></select></label><label>Department <select class="select-control" data-flow-filter="department"><option>All Departments</option>${departmentsList().map(d => `<option ${flowDept === d ? 'selected' : ''}>${escHtml(d)}</option>`).join('')}</select></label><label>Encounter status <select class="select-control" data-flow-filter="encounter"><option>All statuses</option><option ${flowEncounterStatus === 'Admitted' ? 'selected' : ''}>Admitted</option><option ${flowEncounterStatus === 'Recently Discharged' ? 'selected' : ''}>Recently Discharged</option></select></label><label>Transfer status <select class="select-control" data-flow-filter="transfer"><option>All statuses</option>${['Requested', 'Approved', 'In Progress', 'Completed', 'Cancelled'].map(s => `<option ${flowTransferStatus === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label><label>Reporting window <select class="select-control" data-enterprise-range><option ${dateRange() === '30 days' ? 'selected' : ''}>30 days</option><option ${dateRange() === '90 days' ? 'selected' : ''}>90 days</option><option ${dateRange() === '365 days' ? 'selected' : ''}>365 days</option><option ${dateRange() === 'All records' ? 'selected' : ''}>All records</option></select></label></div>
      <div class="ent-stat-grid">${stat('Admitted encounters', active.length, 'Current status in shared demo dataset')}${stat('Admissions in range', admitted.filter(e => withinRange(e.admissionDate)).length, 'Synthetic admission dates')}${stat('Completed discharges', discharged.length, 'Shared discharge timestamps in selected window')}${stat('Average completed stay', completedLos ? `${completedLos.average.toFixed(1)} days` : 'Not available', completedLos ? `${completedLos.count} completed synthetic stays` : 'No valid completed stays in this range', !completedLos)}${stat('Average elapsed stay', avgActiveStay ? `${avgActiveStay.toFixed(1)} days` : 'Not available', 'Date-derived for active synthetic encounters; not discharge-ready duration', !avgActiveStay)}${stat('Planned discharges', 'Not recorded', 'No discharge planning field or feed exists', true)}${stat('Open transfer requests', activeWork, 'Browser-persisted demo workflow only')}</div>
      ${panel('Current synthetic patient distribution', 'Counts group the existing admitted encounters by their current shared department.', `<div class="ent-flow-strip">${movement}</div><p class="ent-note">Historical transfer flow is listed separately and filtered to ${escHtml(dateRange())}.</p>`, 'ent-flow-panel')}
      ${panel('Recorded completed transfer routes', 'Direction and counts come only from human-completed synthetic transfer requests. No patient movement is inferred.', (() => { const routes = countBy(data.transfers.filter(t => t.status === 'Completed' && withinRange(t.completedAt) && (flowDept === 'All Departments' || t.fromDepartment === flowDept || t.toDepartment === flowDept)), t => `${t.fromDepartment} → ${t.toDepartment}`); const entries = Object.entries(routes); return entries.length ? `<div class="ent-flow-strip">${entries.map(([route, count]) => `<div class="ent-flow-node"><b>${escHtml(route)}</b><strong>${count}</strong><span>completed demo transfer(s) · ${escHtml(dateRange())}</span></div>`).join('')}</div>` : '<div class="ent-empty">No completed synthetic transfer routes in the selected time window.</div>'; })())}
      <div class="ent-grid-two">${panel('Recorded admission activity', 'Shared encounter records · newest first', recentAdmissions || '<div class="ent-empty">No matching synthetic admissions.</div>')}${panel('Completed discharges', 'Discharge timestamps present in the shared dataset', recentDischarges || '<div class="ent-empty">No completed discharge records in this range.</div>')}</div>
      ${panel('Human-controlled synthetic discharge updates', 'Explicitly marks a fabricated encounter as Recently Discharged and frees its demo bed; it is not an actual discharge workflow.', `<div class="table-scroll"><table class="data-table ent-table"><thead><tr><th>Patient reference</th><th>Encounter</th><th>Department</th><th>Admission date</th><th>Elapsed stay</th><th>Human action</th></tr></thead><tbody>${dischargeRows || '<tr><td colspan="6">No active synthetic encounters match the current filters.</td></tr>'}</tbody></table></div><p class="ent-note">Discharge is a reversible only through editing browser storage; no clinical decision is implied. Open transfers must be cancelled or completed first.</p>`)}
      ${panel('Create a synthetic transfer request', 'Human-controlled workflow simulation. Completion updates the shared demo department only; this is not an operational transfer.', `<form id="enterprise-transfer-form" class="ent-form"><label>Admitted synthetic encounter<select name="patientId" required>${patientOptions}</select></label><label>Destination department<select name="toDepartment" required>${deptOptions}</select></label><button class="button primary" type="submit" ${patientOptions ? '' : 'disabled'}>Create request</button></form><p class="ent-note">Origin is read from the encounter. Requests can be approved, started, completed, or cancelled using the controls below. No staff identity is verified.</p>`)}
      ${panel('Transfer workflow', 'Only requests explicitly entered in this browser are shown; no transfer feed is connected.', `<div class="table-scroll"><table class="data-table ent-table"><thead><tr><th>Transfer</th><th>Encounter</th><th>Route</th><th>Status</th><th>Requested</th><th>Completed</th><th>Local actor label</th><th>Human action</th></tr></thead><tbody>${transferRows || '<tr><td colspan="8">No synthetic transfer requests. Existing data contains no transfer events.</td></tr>'}</tbody></table></div>`)}
      ${panel('Operational record checks', 'Deterministic checks on synthetic records only; no model-based prediction or autonomous action.', `<div class="ent-availability"><div><span>Open synthetic transfer requests</span><b>${activeWork}</b></div><div><span>Admitted encounters without an assigned demo bed</span><b>${capacityTotals() !== null ? Math.max(0, allActive.length - allBeds().filter(b => b.encounter).length) : 'Not calculable · capacity incomplete or not configured'}</b></div><div><span>Discharge planning delays</span><b>Cannot assess · no planned-discharge timestamps</b></div><div><span>Staffing pressure / workload</span><b>Cannot assess · no staffing data</b></div><div><span>Operational source alerts</span><b>Not connected</b></div></div>`)}
      ${panel('Recorded journey events', 'Existing patient event records only; registration, assessment, discharge planning, and other absent events are not inferred.', `<div class="ent-journeys">${journey}</div>`, 'ent-journey-panel')}${demoMeta}${safety()}`;
  }

  function bedPage() {
    const all = allBeds(), unconfigured = departmentsList().filter(dept => capacityFor(dept) === null);
    const beds = all.filter(b => (!state.bedDepartment || state.bedDepartment === 'All Departments' || b.department === state.bedDepartment) && (!state.bedStatus || state.bedStatus === 'All statuses' || b.status === state.bedStatus));
    const counts = countBy(beds, b => b.status);
    const rows = beds.map(b => `<tr><td>${escHtml(b.id)}</td><td>${escHtml(b.department)}</td><td>${escHtml(b.ward)}</td><td><select class="select-control" data-bed-id="${escHtml(b.id)}" aria-label="Status for ${escHtml(b.id)}">${['Available', 'Occupied', 'Reserved', 'Cleaning', 'Maintenance', 'Unavailable'].map(s => `<option ${b.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select></td><td>${b.encounter ? `<a class="patient-ref" href="#/doctor/patients/${escHtml(b.encounter.patientId)}">${escHtml(b.encounter.patientId)}</a><div class="cell-muted">${escHtml(b.encounter.id)}</div>` : 'No linked encounter'}</td><td>${b.updatedAt ? stamp(b.updatedAt) : 'Seeded synthetic state'}</td></tr>`).join('');
    const categories = ['Occupied', 'Available', 'Reserved', 'Cleaning', 'Maintenance', 'Unavailable'].map(s => `<div><span>${s}</span><b>${counts[s] || 0}</b></div>`).join('');
    const bedFilters = `<div class="ent-context"><label>Department <select class="select-control" data-bed-filter="department"><option>All Departments</option>${departmentsList().map(d => `<option ${state.bedDepartment === d ? 'selected' : ''}>${escHtml(d)}</option>`).join('')}</select></label><label>Bed status <select class="select-control" data-bed-filter="status"><option>All statuses</option>${['Occupied', 'Available', 'Reserved', 'Cleaning', 'Maintenance', 'Unavailable'].map(s => `<option ${state.bedStatus === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label><span>${beds.length} shown · ${all.length} configured beds across ${departmentsList().length - unconfigured.length}/${departmentsList().length} configured departments${unconfigured.length ? ` · ${unconfigured.length} departments unconfigured` : ''}</span></div>`;
    return `${heading('Bed inventory', 'Explicitly configured synthetic demo inventory. No hospital bed board is connected.', beds.length ? actionButton('Export beds', 'export-beds', '', 'button small') : '')}${hospitalSubnav('/hospital/beds')}${bedFilters}
      ${beds.length ? `${unconfigured.length ? `<div class="ent-banner"><b>Partial demo inventory</b><span>${unconfigured.length} department(s) have no configured capacity. Counts below include only explicitly configured departments.</span></div>` : ''}<div class="ent-stat-grid ent-stat-grid-four">${stat('Configured demo beds', beds.length, `${departmentsList().length - unconfigured.length} / ${departmentsList().length} departments configured`)}${stat('Occupied', counts.Occupied || 0, 'Local bed state; not a live census')}${stat('Available', counts.Available || 0, 'Local bed state; not operational availability')}${stat('Other states', beds.length - (counts.Occupied || 0) - (counts.Available || 0), 'Reserved, cleaning, maintenance, unavailable')}</div>${panel('Inventory by status', 'Each configured bed has exactly one status.', `<div class="ent-availability">${categories}</div>`)}${panel('Synthetic bed records', 'Changing a status persists only in this browser and writes to the editable demo journal.', `<div class="table-scroll"><table class="data-table ent-table"><thead><tr><th>Bed ID</th><th>Department</th><th>Ward</th><th>Status</th><th>Linked synthetic encounter</th><th>Last local change</th></tr></thead><tbody>${rows}</tbody></table></div>`)}${safety()}` : all.length ? `${panel('No beds match these filters', 'The selected department/status combination has no configured synthetic beds.', '<div class="ent-empty">Adjust the filters above to view other configured demo beds.</div>')}${safety()}` : capacityTotals() === 0 ? `${panel('Configured capacity is zero', 'A zero value is explicitly configured demo data, so the inventory is empty by design.', '<div class="ent-empty">Edit the department capacity in AYNTRIA ADMIN to generate a synthetic inventory. This does not represent a real facility.</div><a class="button small" href="#/admin/departments">Open department configuration</a>')}${safety()}` : `${panel('No demo capacity configured', 'To avoid presenting invented capacity as real hospital data, the initial inventory is empty.', `<div class="ent-empty">Set a synthetic demo bed capacity per department in AYNTRIA ADMIN → Departments. Created beds will be labeled as locally generated demo inventory and will not represent a real facility.</div><a class="button small" href="#/admin/departments">Open department configuration</a>`)}${safety()}`}`;
  }

  const providerInfo = () => state.intelligence?.status || null;
  const providerRows = () => {
    const info = providerInfo();
    if (!info) return [
      { id: 'medgemma', name: 'MedGemma provider', type: 'Language-model endpoint', status: state.intelligence?.error ? 'Unavailable · API not reachable' : 'Checking local API', configured: 'Not checked', evidence: 'No inference or evaluation evidence recorded' },
      { id: 'embeddinggemma', name: 'EmbeddingGemma provider', type: 'Retrieval provider', status: state.intelligence?.error ? 'Unavailable · API not reachable' : 'Checking local API', configured: 'Not checked', evidence: 'No retrieval evaluation evidence recorded' },
      { id: 'xgboost', name: 'XGBoost research model', type: 'Predictive research model', status: 'Not implemented or trained', configured: 'Not configured', evidence: 'No dataset, model artifact, training, or evaluation record' },
      { id: 'pyhealth', name: 'PyHealth processing pipeline', type: 'Research data pipeline', status: 'Not configured or evaluated', configured: 'Not configured', evidence: 'No installed pipeline or reproducible evaluation record' },
      { id: 'demo-scoring', name: 'AYNTRIA synthetic scoring output', type: 'Static UI demonstration', status: 'Illustrative display only · no model inference', configured: 'Static demo code', evidence: 'No model weights, inference engine, or validation evidence' }
    ];
    const med = info.providers?.medgemma || {}, emb = info.providers?.embeddinggemma || {};
    const statusText = item => item.available ? 'Endpoint responds and configured model is listed' : `${item.status || 'unavailable'} · no successful availability check`;
    return [
      { id: 'medgemma', name: med.model || 'MedGemma provider', type: 'Language-model endpoint', status: statusText(med), configured: med.configured ? 'Configured' : 'Not configured', evidence: 'No evaluation, validation, or deployment evidence recorded' },
      { id: 'embeddinggemma', name: emb.model || 'EmbeddingGemma provider', type: emb.method || 'Retrieval provider', status: statusText(emb), configured: emb.configured ? 'Configured' : 'Not configured', evidence: 'No retrieval-quality evaluation or validation record' },
      { id: 'xgboost', name: 'XGBoost research model', type: 'Predictive research model', status: 'Not implemented or trained', configured: 'Not configured', evidence: 'No dataset, model artifact, training, or evaluation record' },
      { id: 'pyhealth', name: 'PyHealth processing pipeline', type: 'Research data pipeline', status: 'Not configured or evaluated', configured: 'Not configured', evidence: 'No installed pipeline or reproducible evaluation record' },
      { id: 'demo-scoring', name: 'AYNTRIA synthetic scoring output', type: 'Static UI demonstration', status: 'Illustrative display only · no model inference', configured: 'Static demo code', evidence: 'No model weights, inference engine, or validation evidence' }
    ];
  };
  const modelSlug = id => ['medgemma', 'embeddinggemma', 'demo-scoring', 'xgboost', 'pyhealth'].includes(id) ? id : String(id).toLowerCase().includes('embedding') ? 'embeddinggemma' : 'medgemma';
  function trustOverview() {
    const models = providerRows();
    const evaluationCount = 0, activeVersions = 0, missingDocs = models.length;
    const openIssues = models.length + (data.governanceNotes || []).filter(x => !x.resolved).length;
    const cards = [stat('Provider & pipeline entries', models.length, '2 actual sidecar provider probes; other entries are unavailable placeholders'), stat('Active model versions', activeVersions, 'No deployment record available'), stat('Evaluation coverage', '0 documented', 'No evaluation records in this workspace'), stat('Documentation gaps', missingDocs, 'No model cards or license evidence supplied'), stat('Open governance gaps', openIssues, 'Derived from missing evidence; not a risk score'), stat('Evaluation records', evaluationCount, 'No AUROC, AUPRC, calibration, fairness, or drift evidence')].join('');
    const table = models.map(m => `<tr><td><a class="patient-ref" href="#/trust/models/${modelSlug(m.id)}">${escHtml(m.name)}</a><div class="cell-muted">Probe only · not a model registry entry</div></td><td>${escHtml(m.type)}</td><td>${escHtml(m.configured)}</td><td>${escHtml(m.status)}</td><td>Not documented</td><td>${escHtml(m.evidence)}</td><td><a class="button small" href="#/trust/models/${modelSlug(m.id)}">Evidence</a></td></tr>`).join('');
    const limitations = `<div class="ent-availability"><div><span>Model performance metrics</span><b>None recorded</b></div><div><span>Fairness analysis</span><b>Unavailable · no suitable evaluation dataset</b></div><div><span>Data / model drift</span><b>Unavailable · no monitoring baseline or outcome labels</b></div><div><span>SHAP explanations</span><b>Not implemented for an actual model</b></div><div><span>Clinical validation</span><b>None documented · do not infer</b></div><div><span>Governance persistence</span><b>Browser-only notes · editable</b></div></div>`;
    return `${heading('AI Governance & Transparency', 'Evidence-based provider status, documentation gaps, and human oversight notes.', `${linkButton('Review notes', '/trust/reviews', 'button small')}`)}${trustSubnav('/trust/overview')}
      <div class="ent-banner"><b>SYNTHETIC RESEARCH DEMO — NOT FOR CLINICAL USE.</b><span>A reachable endpoint is not evidence of model inference, training, validation, regulatory clearance, or clinical readiness.</span></div>
      <div class="ent-stat-grid ent-stat-grid-three">${cards}</div>
      ${panel('Provider registry probes', 'The local sidecar reports endpoint/model-list checks. No formal model registry or evaluation service is implemented.', `<div class="table-scroll"><table class="data-table ent-table"><thead><tr><th>Provider</th><th>Type</th><th>Configuration</th><th>Live check</th><th>Model card</th><th>Evaluation evidence</th><th>Details</th></tr></thead><tbody>${table}</tbody></table></div>`, 'ent-table-panel')}
      <div class="ent-grid-two">${panel('Recent local governance notes', 'Editable browser-local notes do not change model state, validation, or deployment.', renderGovernanceNotes())}${panel('Governance evidence gaps', 'No unsupported performance, fairness, drift, or validation claims are generated.', limitations)}${panel('Human oversight', 'Notes document a local review action only; they do not approve, validate, suspend, or deploy a model.', `<form id="enterprise-governance-form" class="ent-form ent-form-stack"><label>Provider / topic<select name="target"><option>MedGemma provider</option><option>EmbeddingGemma provider</option><option>Research demo scoring output</option></select></label><label>Review note<textarea name="note" maxlength="1000" required placeholder="Synthetic governance note only. Do not include patient information."></textarea></label><button class="button primary" type="submit">Record local review note</button></form><p class="ent-note">Actor labels are not authenticated; local notes are editable and not an immutable audit trail.</p>`)} </div>${demoMeta}${safety()}`;
  }

  function modelDetail(route) {
    const id = route.split('/').pop(), info = providerInfo(), rows = providerRows();
    const model = rows.find(m => modelSlug(m.id) === id) || rows[0];
    const title = model?.name || (id === 'demo-scoring' ? 'AYNTRIA synthetic scoring output' : 'Provider not found');
    const card = `<div class="ent-availability"><div><span>Registration</span><b>Not in a formal model registry</b></div><div><span>Runtime / configured</span><b>${escHtml(model?.configured || 'Not checked')} · ${escHtml(model?.status || 'no provider record')}</b></div><div><span>Version</span><b>Not supplied</b></div><div><span>Training dataset / evaluation dataset</span><b>Not documented</b></div><div><span>Intended use</span><b>${id === 'demo-scoring' ? 'UI demonstration only; static synthetic output, not inference' : 'Provider metadata probe only; no clinical use authorized'}</b></div><div><span>Evaluation metrics</span><b>None recorded; not estimated</b></div><div><span>License / model card</span><b>Not supplied to this workspace</b></div><div><span>Known limitations</span><b>Availability check cannot establish safe or accurate outputs</b></div><div><span>Fairness / drift</span><b>Not evaluated; sample groups and baselines unavailable</b></div><div><span>Human oversight</span><b>Independent review required; no automated deployment</b></div></div>`;
    return `${heading(escHtml(title), 'Evidence record · only facts available from the local provider probe are shown.', `${linkButton('Governance overview', '/trust/overview', 'button small')}`)}${trustSubnav('/trust/overview')}
      <div class="ent-banner"><b>Not clinically validated</b><span>Configured, reachable, loaded, trained, evaluated, validated, and deployed are distinct states. This project only probes availability and model listing.</span></div>
      ${panel('Model card & evidence', `Provider check status: ${escHtml(model?.status || (info ? 'no provider metadata' : 'waiting for local API'))}`, card)}
      ${panel('Local review notes', 'Browser-only; not authenticated or immutable.', renderGovernanceNotes(id))}${demoMeta}${safety()}`;
  }
  function renderGovernanceNotes(id = '') {
    const notes = (data.governanceNotes || []).filter(n => !id || modelSlug(n.target.toLowerCase().includes('embedding') ? 'embeddinggemma' : 'medgemma') === id);
    return notes.length ? `<div class="ent-list">${notes.map(n => `<div class="ent-list-row"><b>${escHtml(n.target)}</b><span>${escHtml(n.note)}</span><time>${stamp(n.at)}</time></div>`).join('')}</div>` : '<div class="ent-empty">No local review notes recorded.</div>';
  }
  function trustReviews() {
    const notes = (data.governanceNotes || []).slice().sort((a, b) => b.at.localeCompare(a.at));
    const rows = notes.map(n => `<tr><td>${stamp(n.at)}</td><td>${escHtml(n.target)}</td><td>${escHtml(n.actor)}</td><td>${escHtml(n.note)}</td><td>Browser localStorage · editable</td></tr>`).join('');
    return `${heading('Local Governance Review Notes', 'A browser-local journal for demonstration; it is not an authenticated or tamper-proof audit record.')}${trustSubnav('/trust/reviews')}${panel('Review notes', 'Notes do not change model configuration, validation state, or deployment.', `<div class="table-scroll"><table class="data-table ent-table"><thead><tr><th>Timestamp</th><th>Target</th><th>Actor label</th><th>Note</th><th>Storage</th></tr></thead><tbody>${rows || '<tr><td colspan="5">No review notes recorded.</td></tr>'}</tbody></table></div>`)}${demoMeta}${safety()}`;
  }

  const roles = [
    ['Platform Super Admin', ['View Hospital Analytics', 'Manage Organizations', 'Manage Users', 'Manage Roles', 'View AI Governance', 'Manage AI Models', 'Approve Model Changes', 'Access Audit Records']],
    ['Organization Admin', ['View Hospital Analytics', 'Manage Departments', 'Manage Users', 'Manage Organization Settings', 'View AI Governance', 'Access Audit Records']],
    ['Hospital Director', ['View Hospital Analytics', 'View AI Governance', 'Access Audit Records']],
    ['Department Manager', ['View Hospital Analytics', 'Manage Departments']],
    ['Doctor', ['View Clinical Records', 'Edit Clinical Records', 'Review Research Alerts']],
    ['Nurse', ['View Clinical Records', 'Review Research Alerts']],
    ['Clinical Reviewer', ['Review Research Alerts', 'View AI Governance']],
    ['Data Analyst', ['View Hospital Analytics', 'View AI Governance']],
    ['Read-Only Auditor', ['View Hospital Analytics', 'View AI Governance', 'Access Audit Records']]
  ];
  const permissions = ['View Clinical Records', 'Edit Clinical Records', 'View Hospital Analytics', 'Manage Departments', 'Manage Users', 'Review Research Alerts', 'View AI Governance', 'Manage AI Models', 'Approve Model Changes', 'Manage Organization Settings', 'Access Audit Records'];
  const demoUser = () => ({ id: 'USR-DEMO-01', name: 'Local workspace operator', email: 'local-operator@example.invalid', role: data.demoUserRole || 'Read-Only Auditor', department: data.demoUserDepartment || 'Not assigned', status: data.demoUserStatus || 'Active' });
  const currentAudit = () => {
    const query = String(state.enterpriseAuditQuery || '').trim().toLowerCase(), source = state.enterpriseAuditSource || 'All sources', range = state.enterpriseAuditRange || 'All time';
    return [
      ...(serverAudit || []).map(e => ({ ...e, source: 'Local sidecar API · SQLite; unauthenticated demo' })),
      ...(data.localEvents || []).map(e => ({ ...e, source: 'Browser journal · editable, not immutable' }))
    ].sort((a, b) => String(b.timestamp || b.created_at || b.at || '').localeCompare(String(a.timestamp || a.created_at || a.at || '')))
      .filter(e => source === 'All sources' || source === 'Sidecar API' && e.source.startsWith('Local sidecar') || source === 'Browser journal' && e.source.startsWith('Browser journal'))
      .filter(e => !query || `${e.event_type || e.action || e.type || ''} ${e.actor || ''} ${e.resource_id || e.target || ''} ${e.description || JSON.stringify(e.details || '')} ${e.source}`.toLowerCase().includes(query))
      .filter(e => range === 'All time' || new Date(e.timestamp || e.created_at || e.at).getTime() >= Date.now() - Number(range.split(' ')[1] || 0) * 86400000);
  };
  function adminOverview() {
    const user = demoUser(), allIntegrations = integrationRows(), api = state.intelligence?.status;
    const connected = allIntegrations.filter(x => x.connected).length;
    const health = state.intelligence?.error ? 'Unavailable' : api ? 'API reachable' : 'Not checked';
    return `${heading('Platform Administration', 'One synthetic organization, shared departments, and transparent local service status.', `${linkButton('System health', '/admin/system', 'button small')}`)}${adminSubnav('overview')}
      <div class="ent-banner"><b>SYNTHETIC ENTERPRISE WORKSPACE</b><span>Administration, roles, and audit views are not protected by login or server-enforced RBAC.</span></div>
      <div class="ent-stat-grid ent-stat-grid-four">${stat('Organizations', '1 demo tenant', 'Client-side synthetic record')}${stat('Users', '1 demo profile', 'No account or credential exists')}${stat('Departments', departmentsList().length, 'Shared with Doctor and Hospital modules')}${stat('Configured model endpoints', providerRows().filter(m => m.configured === 'Configured').length, 'Local sidecar metadata only')}${stat('Integration checks responding', connected, `${allIntegrations.length} listed · no unsupported connected claims`)}${stat('Platform usage', 'Not measured', 'No authenticated usage telemetry or analytics service', true)}${stat('API status', health, 'Live status probe; see System Health', !api)}${stat('Subscription', data.plan, 'Demo selection only · no contract or billing')}${stat('Current demo role', user.role, 'Illustrative label · permissions not enforced') }</div>
      ${panel('Shared organization', 'All included encounter records belong to this single synthetic scope.', `<div class="ent-availability"><div><span>Organization</span><b>${escHtml(data.organization.name)}</b></div><div><span>Organization ID</span><b>${escHtml(data.organization.id)}</b></div><div><span>Current encounter records</span><b>${encounters.length} synthetic</b></div><div><span>Configured departments</span><b>${departmentsList().length}</b></div><div><span>API / storage boundary</span><b>${api ? `${escHtml(api.storage?.kind || 'API')} · access control ${escHtml(api.storage?.access_control || 'not verified')}` : 'Not checked'}</b></div></div>`)}
      ${panel('Administrative activity', 'Recent changes in the browser-local demo journal.', `<div class="ent-list">${(data.localEvents || []).slice(0, 5).map(e => `<div class="ent-list-row"><b>${escHtml(e.type)}</b><span>${escHtml(e.description)}</span><time>${stamp(e.at)}</time></div>`).join('') || '<div class="ent-empty">No local admin changes recorded.</div>'}</div><a class="button small" href="#/admin/audit">Open audit view</a>`)}${demoMeta}${safety()}`;
  }
  function adminOrganizations() {
    const query = String(state.organizationQuery || '').trim().toLowerCase(), filter = state.organizationStatusFilter || 'All statuses';
    const matches = (filter === 'All statuses' || (data.organization.status || 'Active') === filter) && `${data.organization.id} ${data.organization.name} ${data.organization.type} ${data.organization.country} ${data.organization.city}`.toLowerCase().includes(query);
    return `${heading('Organizations', 'One editable synthetic organization record is available in this local demo.')}${adminSubnav('organizations')}
      ${panel('Find organizations', 'Search and filter the single local demo tenant.', `<div class="ent-audit-toolbar"><label>Search by name, ID, type, or location<input type="search" data-input="enterprise-org-search" value="${escHtml(state.organizationQuery || '')}" placeholder="Search organization records"></label><label>Status<select class="select-control" data-org-filter><option ${filter === 'All statuses' ? 'selected' : ''}>All statuses</option><option ${filter === 'Active' ? 'selected' : ''}>Active</option><option ${filter === 'Suspended' ? 'selected' : ''}>Suspended</option></select></label><span>${matches ? '1 synthetic record' : 'No matching synthetic organizations'}</span></div>`)}
      ${matches ? panel('Organization profile', 'Changes persist only in this browser and are not server-side tenant configuration.', `<form id="enterprise-organization-form" class="ent-form"><label>Organization name<input name="name" required maxlength="100" value="${escHtml(data.organization.name)}"></label><label>Organization type<input name="type" required maxlength="80" value="${escHtml(data.organization.type)}"></label><label>Country reference<input name="country" maxlength="80" value="${escHtml(data.organization.country || 'Not configured')}"></label><label>City reference<input name="city" maxlength="80" value="${escHtml(data.organization.city || 'Not configured')}"></label><label>Contact reference<input name="contact" maxlength="100" value="${escHtml(data.organization.contact || '')}" placeholder="Not configured"></label><label>Status<select name="status"><option ${data.organization.status === 'Active' ? 'selected' : ''}>Active</option><option ${data.organization.status === 'Suspended' ? 'selected' : ''}>Suspended</option></select></label><label>Organization ID<input value="${escHtml(data.organization.id)}" readonly></label><button type="submit" class="button primary">Save demo profile</button></form><div class="ent-availability"><div><span>Country / city</span><b>${escHtml(data.organization.country || 'Not configured')} / ${escHtml(data.organization.city || 'Not configured')}</b></div><div><span>Contact reference</span><b>${escHtml(data.organization.contact || 'Not configured')}</b></div><div><span>Subscription plan</span><b>${escHtml(data.plan)} · demo only</b></div><div><span>Organization status</span><b>${escHtml(data.organization.status || 'Active')} · local demo setting</b></div><div><span>Enabled modules</span><b>${moduleDefs.filter(([id]) => data.moduleEntitlements?.[id] !== false).map(([, label]) => label).map(escHtml).join(', ') || 'None'}</b></div></div>`) : `${panel('No matching organization', 'The one synthetic demo organization does not match the current search/filter.', '<div class="ent-empty">Clear search or restore All statuses to view the local demo record.</div>')}`}${demoMeta}${safety()}`;
  }
  function adminDepartments() {
    const rows = departmentsList().map(dept => {
      const cap = capacityFor(dept), beds = bedsFor(dept), occ = beds.filter(b => b.status === 'Occupied').length;
      const active = activeEncounters().filter(e => deptFor(e) === dept).length, status = data.departmentStatus?.[dept] || 'Active';
      return `<tr><td><b>${escHtml(dept)}</b><div class="cell-muted">${escHtml(idForDept(dept))} · shared entity</div></td><td>${active}</td><td>Not tracked</td><td>${cap === null ? 'Not configured' : cap}</td><td>${cap === null ? 'Unavailable' : `${occ} occupied · ${beds.filter(b => b.status === 'Available').length} available · ${beds.filter(b => !['Occupied', 'Available'].includes(b.status)).length} other`}</td><td><select class="select-control" data-dept-status="${escHtml(dept)}"><option ${status === 'Active' ? 'selected' : ''}>Active</option><option ${status === 'Inactive' ? 'selected' : ''}>Inactive</option></select></td><td><form class="ent-inline-form" data-capacity-form="${escHtml(dept)}"><label class="sr-only" for="cap-${slug(dept)}">Synthetic bed capacity for ${escHtml(dept)}</label><input id="cap-${slug(dept)}" name="capacity" type="number" min="0" max="200" value="${cap === null ? '' : cap}" placeholder="Not set"><button class="button small" type="submit">Save demo capacity</button></form></td></tr>`;
    }).join('');
    return `${heading('Department Management', 'Department records are shared with Doctor and Hospital views; capacity is blank unless explicitly entered as synthetic demo data.')}${adminSubnav('departments')}
      ${panel('Shared departments', 'A capacity value entered here creates a local synthetic bed inventory, never a real operational metric.', `<div class="table-scroll"><table class="data-table ent-table"><thead><tr><th>Department</th><th>Active encounters</th><th>Assigned staff</th><th>Demo capacity</th><th>Bed state</th><th>Status</th><th>Configure</th></tr></thead><tbody>${rows}</tbody></table></div>`)}
      ${panel('Add a synthetic department', 'This local record becomes available in Hospital, Flow, and Doctor department filters.', `<form id="enterprise-department-form" class="ent-form"><label>Department name<input name="name" maxlength="60" required placeholder="Example: Demo Unit"></label><button type="submit" class="button primary">Add demo department</button></form><p class="ent-note">Use a fabricated unit name. New demo departments start with no capacity and no assigned encounters.</p>`)}
      <p class="ent-note">Saving a demo capacity seeds up to 200 synthetic beds. Existing admitted encounters are associated with the first beds up to capacity; excess encounters remain unassigned. Bed status changes are shared with Hospital and Flow views.</p>${demoMeta}${safety()}`;
  }
  function adminUsers() {
    const user = demoUser();
    return `${heading('User Management', 'A single fabricated operator profile demonstrates role selection only; there are no actual user accounts.')}${adminSubnav('users')}
      ${panel('Demo operator', 'Do not enter credentials or real personal information. Role selection is not authorization.', `<div class="table-scroll"><table class="data-table ent-table"><thead><tr><th>User reference</th><th>Display name</th><th>Email reference</th><th>Organization</th><th>Department</th><th>Role</th><th>Status</th><th>Last activity</th></tr></thead><tbody><tr><td>${escHtml(user.id)}</td><td>${escHtml(user.name)}</td><td>${escHtml(user.email)}</td><td>${escHtml(data.organization.name)}</td><td>${escHtml(user.department)}</td><td>${escHtml(user.role)}</td><td>${escHtml(user.status)}</td><td>Not tracked</td></tr></tbody></table></div><form id="enterprise-user-form" class="ent-form"><label>Demo department<select name="department"><option>Not assigned</option>${departmentsList().map(d => `<option ${user.department === d ? 'selected' : ''}>${escHtml(d)}</option>`).join('')}</select></label><label>Demo role<select name="role">${roles.map(([r]) => `<option ${user.role === r ? 'selected' : ''}>${escHtml(r)}</option>`).join('')}</select></label><label>Demo account status<select name="status">${['Active', 'Inactive'].map(s => `<option ${user.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label><button class="button primary" type="submit">Save local demo setting</button></form>`)}
      <div class="ent-banner"><b>Security boundary</b><span>This user and role data are client-side only. No sign-in, credentials, account lifecycle, or server permission enforcement exists.</span></div>${demoMeta}${safety()}`;
  }
  function adminRoles() {
    const rows = roles.map(([role, allow]) => `<tr><td>${escHtml(role)}</td>${permissions.map(p => `<td><span class="ent-permission ${allow.includes(p) ? 'yes' : 'no'}" aria-label="${allow.includes(p) ? 'Demo permission listed' : 'Not listed'}">${allow.includes(p) ? '●' : '—'}</span></td>`).join('')}</tr>`).join('');
    return `${heading('Roles & Permissions', 'Least-privilege reference matrix for a future authenticated service; it does not control access here.')}${adminSubnav('roles')}
      <div class="ent-banner"><b>Demonstration only</b><span>Changing or hiding a frontend role cannot secure data. Server-side authentication and authorization are not implemented.</span></div>
      ${panel('Illustrative permission matrix', 'Listed permissions are a design reference, not enforced policy.', `<div class="table-scroll"><table class="data-table ent-table ent-permission-table"><thead><tr><th>Role</th>${permissions.map(p => `<th>${escHtml(p)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`)}${demoMeta}${safety()}`;
  }
  const plans = [
    ['AYNTRIA START', 'Conceptual starter module set', 'Not for sale from this demo'],
    ['AYNTRIA PROFESSIONAL', 'Conceptual team module set', 'Not for sale from this demo'],
    ['AYNTRIA ENTERPRISE', 'Conceptual multi-module entitlement', 'Selected demo label · no contract']
  ];
  const moduleDefs = [['patient-intelligence', 'Patient Intelligence'], ['clinical-research', 'Clinical Predictive Research'], ['hospital', 'AYNTRIA HOSPITAL'], ['flow', 'AYNTRIA FLOW'], ['trust', 'AYNTRIA TRUST'], ['admin', 'AYNTRIA ADMIN'], ['clinical-knowledge', 'Clinical Knowledge'], ['integrations', 'Advanced Integrations']];
  function adminSubscriptions() {
    return `${heading('Plans & Module Entitlements', 'Conceptual packaging for product exploration; no billing, contract, or payment processor is connected.')}${adminSubnav('subscriptions')}
      ${panel('Demo plan selection', 'Plan names are non-commercial placeholders and create no real subscription.', `<form id="enterprise-plan-form" class="ent-form"><label>Selected plan<select name="plan">${plans.map(([plan]) => `<option ${data.plan === plan ? 'selected' : ''}>${escHtml(plan)}</option>`).join('')}</select></label><button class="button primary" type="submit">Save demo plan</button></form><div class="ent-plan-grid">${plans.map(([name, desc, status]) => `<article class="ent-plan"><b>${name}</b><span>${desc}</span><small>${status}</small></article>`).join('')}</div>`)}
      ${panel('Plan metadata', 'No commercial limits, renewal schedule, subscription status, or usage meter are connected.', `<div class="ent-availability"><div><span>User limit</span><b>Not configured</b></div><div><span>Organization limit</span><b>Not configured</b></div><div><span>Renewal date</span><b>Not applicable · no contract</b></div><div><span>Usage overview</span><b>Not measured · no authenticated telemetry</b></div></div>`)}
      ${panel('Module entitlement flags', 'These browser-only flags describe a conceptual organization setting; they do not restrict navigation or API access.', `<div class="ent-availability">${moduleDefs.map(([id, label]) => `<label class="ent-toggle"><span>${label}</span><input type="checkbox" data-module-entitlement="${id}" ${data.moduleEntitlements?.[id] !== false ? 'checked' : ''}><small>${data.moduleEntitlements?.[id] !== false ? 'Selected for demo organization' : 'Not selected'}</small></label>`).join('')}</div>`)}${demoMeta}${safety()}`;
  }
  function integrationRows() {
    const info = providerInfo(), med = info?.providers?.medgemma, emb = info?.providers?.embeddinggemma;
    return [
      { name: 'Local AYNTRIA sidecar API', type: 'HTTP API', provider: 'Local Python service', configured: Boolean(info), connected: Boolean(info) && !state.intelligence?.error, status: info ? 'Status endpoint responded' : (state.intelligence?.error || 'Not checked'), evidence: 'GET /api/status' },
      { name: 'MedGemma provider endpoint', type: 'Model provider', provider: med?.model || 'Environment configuration', configured: Boolean(med?.configured), connected: Boolean(med?.available), status: med ? (med.available ? 'Model listed by endpoint' : med.status || 'Unavailable') : 'Not checked', evidence: 'Provider availability probe; not inference' },
      { name: 'EmbeddingGemma provider endpoint', type: 'Embedding provider', provider: emb?.model || emb?.method || 'Environment configuration', configured: Boolean(emb?.configured), connected: Boolean(emb?.available), status: emb ? (emb.available ? 'Endpoint/model available' : emb.status || 'Unavailable') : 'Not checked', evidence: 'Provider availability probe; not retrieval evaluation' },
      ...[['FHIR R4', 'Healthcare interoperability'], ['EHR / ADT', 'Clinical system'], ['Laboratory information system', 'Clinical system'], ['External analytics', 'Analytics service'], ['Document storage', 'Storage service']].map(([name, type]) => ({ name, type, provider: 'Not configured', configured: false, connected: false, status: 'Not configured; no connection test exists', evidence: 'No credentials or integration endpoint supplied' }))
    ];
  }
  function adminIntegrations() {
    const rows = integrationRows().map(x => `<tr><td><b>${escHtml(x.name)}</b></td><td>${escHtml(x.type)}</td><td>${escHtml(x.provider || '—')}</td><td>${escHtml(data.organization.name)} · demo scope</td><td>${x.configured ? 'Configured' : 'Not configured'}</td><td><span class="ent-state ${x.connected ? 'ok' : ''}">${escHtml(x.status)}</span></td><td>Not applicable · no sync job</td><td>${state.intelligence?.error ? escHtml(state.intelligence.error) : 'No error record available'}</td><td>${escHtml(x.evidence)}</td></tr>`).join('');
    return `${heading('Integrations', 'Only local provider checks are reported as observed; external hospital feeds are not configured.')}${adminSubnav('integrations')}
      ${panel('Integration status', 'An endpoint responding does not establish inference quality, data synchronization, or production readiness.', `<div class="table-scroll"><table class="data-table ent-table"><thead><tr><th>Integration</th><th>Type</th><th>Provider</th><th>Organization</th><th>Configuration</th><th>Connection status</th><th>Last successful sync</th><th>Last error</th><th>Evidence / limitation</th></tr></thead><tbody>${rows}</tbody></table></div>`)}${demoMeta}${safety()}`;
  }
  function adminSystem() {
    const info = providerInfo(), providers = providerRows();
    const rows = [
      ['Frontend', 'Current document rendered in this browser', 'Loaded'],
      ['Backend API', state.intelligence?.error || 'GET /api/status', info ? 'Reachable' : (state.intelligence?.error ? 'Unavailable' : 'Not checked')],
      ['SQLite storage', info?.storage?.kind || 'No storage metadata', info ? 'Metadata reported · database readiness not probed' : 'Not checked'],
      ['Storage trust boundary', info?.storage?.access_control || 'No access-control metadata', 'No authenticated user-level authorization'],
      ['MedGemma', providers[0]?.status || 'Not checked', providers[0]?.configured || 'Not checked'],
      ['Embedding provider', providers[1]?.status || 'Not checked', providers[1]?.configured || 'Not checked'],
      ['Background jobs', 'No job worker implemented', 'Not implemented'],
      ['FHIR / EHR feeds', 'No endpoints configured', 'Not connected'],
      ['Server authorization', 'API advertises access_control not implemented', 'Not implemented']
    ].map(([name, detail, status]) => `<tr><td>${escHtml(name)}</td><td>${escHtml(detail)}</td><td>${escHtml(status)}</td></tr>`).join('');
    return `${heading('System Health', 'Live local API metadata plus explicitly unavailable services. No production uptime claim.')}${adminSubnav('system')}
      <div class="ent-banner"><b>Last check:</b><span>${info ? 'Local status API returned successfully during this page session.' : state.intelligence?.error ? `Local status request failed: ${escHtml(state.intelligence.error)}` : 'Waiting for the local sidecar status request.'}</span></div>
      ${panel('Service status', 'SQLite kind is reported by /api/status; database readiness is not independently probed.', `<div class="table-scroll"><table class="data-table ent-table"><thead><tr><th>Component</th><th>Evidence</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table></div>`)}${panel('Operational checks not present', 'A status label is not a monitoring, security, or resilience control.', `<div class="ent-availability"><div><span>Database health query</span><b>Not implemented</b></div><div><span>Storage capacity / backup check</span><b>Not implemented</b></div><div><span>Worker queue / jobs</span><b>Not implemented</b></div><div><span>Authentication / RBAC</span><b>Not implemented</b></div><div><span>Last health endpoint</span><b>${info ? 'API status responded · this session' : 'Unavailable / not checked'}</b></div></div>`)}${demoMeta}${safety()}`;
  }
  function adminAudit() {
    const events = currentAudit(), pageSize = 10, pageCount = Math.max(1, Math.ceil(events.length / pageSize));
    state.enterpriseAuditPage = Math.min(Math.max(1, state.enterpriseAuditPage || 1), pageCount);
    const page = state.enterpriseAuditPage, visible = events.slice((page - 1) * pageSize, page * pageSize);
    const rows = visible.map(e => `<tr><td>${stamp(e.timestamp || e.created_at || e.at)}</td><td>${escHtml(e.event_type || e.action || e.type || 'Local event')}</td><td>${escHtml(e.actor || e.actor_id || 'Local label')}</td><td>${escHtml(e.target || e.target_id || e.resource_id || '—')}</td><td>${escHtml(e.description || e.detail || JSON.stringify(e.details || ''))}</td><td>${escHtml(e.source || '—')}</td></tr>`).join('');
    return `${heading('Audit Events', 'Server-side sidecar events and editable browser journal are separated by source.')}${adminSubnav('audit')}
      ${panel('Administrative and governance events', 'The local sidecar uses SQLite but is unauthenticated; browser records can be edited. Neither is tamper-proof or independently attributable.', `<div class="ent-audit-toolbar"><label>Search events<input type="search" data-input="enterprise-audit-search" value="${escHtml(state.enterpriseAuditQuery || '')}" placeholder="Action, actor, target, details"></label><label>Date range<select class="select-control" data-audit-range><option ${!state.enterpriseAuditRange || state.enterpriseAuditRange === 'All time' ? 'selected' : ''}>All time</option><option ${state.enterpriseAuditRange === 'Last 7 days' ? 'selected' : ''}>Last 7 days</option><option ${state.enterpriseAuditRange === 'Last 30 days' ? 'selected' : ''}>Last 30 days</option><option ${state.enterpriseAuditRange === 'Last 90 days' ? 'selected' : ''}>Last 90 days</option></select></label><label>Source<select class="select-control" data-audit-source><option ${!state.enterpriseAuditSource || state.enterpriseAuditSource === 'All sources' ? 'selected' : ''}>All sources</option><option ${state.enterpriseAuditSource === 'Sidecar API' ? 'selected' : ''}>Sidecar API</option><option ${state.enterpriseAuditSource === 'Browser journal' ? 'selected' : ''}>Browser journal</option></select></label><button class="button small" data-action="enterprise-audit-refresh">Refresh sidecar events</button><button class="button small" data-action="enterprise-audit-export">Export filtered events</button></div><div class="table-scroll"><table class="data-table ent-table"><thead><tr><th>Timestamp</th><th>Event</th><th>Actor reference</th><th>Target</th><th>Description</th><th>Source / trust boundary</th></tr></thead><tbody>${rows || '<tr><td colspan="6">No events match. The API may be unavailable or filters may exclude all records.</td></tr>'}</tbody></table></div><div class="ent-pagination"><span>${events.length ? `${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, events.length)} of ${events.length} filtered events` : '0 events'}</span><div><button class="button small" data-action="enterprise-audit-page" data-page="${page - 1}" ${page <= 1 ? 'disabled' : ''}>Previous</button><span>Page ${page} of ${pageCount}</span><button class="button small" data-action="enterprise-audit-page" data-page="${page + 1}" ${page >= pageCount ? 'disabled' : ''}>Next</button></div></div><p class="ent-note" id="enterprise-audit-status">${serverAudit === null ? 'Loading local API audit events…' : `Sidecar events loaded: ${serverAudit.length}${serverAuditError ? ` · ${escHtml(serverAuditError)}` : ''}.`} Browser journal entries: ${(data.localEvents || []).length}.</p>`)}${demoMeta}${safety()}`;
  }
  function renderAdmin(route) {
    const key = route.split('/')[2] || 'overview';
    const pages = { overview: adminOverview, organizations: adminOrganizations, departments: adminDepartments, users: adminUsers, roles: adminRoles, subscriptions: adminSubscriptions, integrations: adminIntegrations, system: adminSystem, audit: adminAudit };
    return (pages[key] || adminOverview)();
  }

  const isRoute = route => {
    if (routes.some(pattern => pattern === route)) return true;
    if (/^\/hospital\/departments\/[a-z0-9-]+$/.test(route)) return Boolean(bySlug(route.split('/').pop()));
    if (/^\/trust\/models\/(medgemma|embeddinggemma|demo-scoring|xgboost|pyhealth)$/.test(route)) return true;
    return /^\/admin\/(overview|organizations|departments|users|roles|subscriptions|integrations|system|audit)$/.test(route);
  };
  const moduleForRoute = route => route.startsWith('/hospital') ? 'hospital' : route.startsWith('/trust') ? 'trust' : route.startsWith('/admin') ? 'admin' : 'doctor';
  const navigation = () => [
    ['hospital', 'AYNTRIA HOSPITAL', '/hospital/overview', 'hospital'],
    ['flow', 'AYNTRIA FLOW', '/hospital/flow', 'activity'],
    ['trust', 'AYNTRIA TRUST', '/trust/overview', 'shield'],
    ['admin', 'AYNTRIA ADMIN', '/admin/overview', 'settings']
  ];
  const navigationKey = route => route.startsWith('/hospital/flow') || route.startsWith('/hospital/beds') ? 'flow' : moduleForRoute(route);
  const title = route => routeTitles[route] || (route.startsWith('/hospital/departments/') ? `Department · ${bySlug(route.split('/').pop()) || ''}` : route.startsWith('/trust/models/') ? 'AYNTRIA TRUST · Model evidence' : null);
  const headerContext = () => data.organization.name;
  const sharedDomainSnapshot = () => ({
    organization: { ...data.organization },
    departments: departmentsList().map(name => ({ id: idForDept(name), organizationId: data.organization.id, name, bedCapacity: capacityFor(name), status: data.departmentStatus?.[name] || 'Active' })),
    users: [demoUser()], patients: patients.map(p => ({ ...p, organizationId: data.organization.id })),
    encounters: encounters.map(e => ({ ...e, organizationId: data.organization.id })),
    transfers: data.transfers.map(t => ({ ...t, organizationId: data.organization.id }))
  });
  const applyDepartmentOverrides = () => {
    for (const p of patients) {
      const transfer = latestCompletedTransfer(p.id), dept = transfer?.toDepartment || data.departmentOverrides?.[p.id];
      if (dept && departmentsList().includes(dept)) p.departmentId = dept;
      const dischargeDate = data.dischargeOverrides?.[p.id], encounter = encounters.find(e => e.patientId === p.id);
      if (dischargeDate && Number.isFinite(new Date(dischargeDate).getTime())) {
        p.encounterStatus = 'Recently Discharged';
        if (encounter) { encounter.status = 'Recently Discharged'; encounter.dischargeDate = dischargeDate; }
      }
      p.organizationId = data.organization.id;
    }
    for (const e of encounters) {
      const transfer = latestCompletedTransfer(e.patientId), dept = transfer?.toDepartment || data.departmentOverrides?.[e.patientId];
      if (dept && departmentsList().includes(dept)) e.departmentId = dept;
      e.organizationId = data.organization.id;
    }
  };

  const render = route => {
    applyDepartmentOverrides();
    if (route === '/hospital/overview') return hospitalOverview();
    if (route === '/hospital/flow') return flowOverview();
    if (route === '/hospital/beds') return bedPage();
    if (route.startsWith('/hospital/departments/')) return departmentPage(route);
    if (route === '/trust/overview') return trustOverview();
    if (route === '/trust/reviews') return trustReviews();
    if (route.startsWith('/trust/models/')) return modelDetail(route);
    if (route.startsWith('/admin/')) return renderAdmin(route);
    return `${heading('Module unavailable', 'Choose a module from the navigation.')}${safety()}`;
  };

  function notify(message) { showToast(message); }
  function updateCapacity(dept, raw) {
    if (!departmentsList().includes(dept)) return notify('Choose a department in the shared demo list.');
    if (String(raw ?? '').trim() === '') {
      delete data.capacities[dept]; noteEvent('Demo capacity removed', idForDept(dept), `${dept}: synthetic demo capacity unset.`);
      notify('Demo capacity removed; Hospital and Flow now report it as unavailable.'); return;
    }
    const capacity = Number(raw);
    if (!Number.isInteger(capacity) || capacity < 0 || capacity > 200) return notify('Enter a whole-number demo capacity from 0 to 200.');
    data.capacities[dept] = capacity;
    noteEvent('Demo capacity changed', idForDept(dept), `${dept}: synthetic bed capacity set to ${capacity}.`);
    notify('Synthetic demo capacity saved and shared with Hospital and Flow views.');
  }
  function handleAction(action, el) {
    if (action === 'enterprise-export-hospital') {
      const selectedDept = state.hospitalDepartment || 'All Departments';
      const exportDepartments = departmentsList().filter(dept => selectedDept === 'All Departments' || dept === selectedDept);
      const rows = [['Department', 'Active synthetic encounters', 'Configured demo capacity', 'Occupied demo beds', 'Available demo beds', 'Admissions in range', 'Discharges in range'], ...exportDepartments.map(dept => {
        const beds = bedsFor(dept), cap = capacityFor(dept);
        return [dept, activeEncounters().filter(e => deptFor(e) === dept).length, cap === null ? 'Not configured' : cap, cap === null ? 'Not configured' : beds.filter(b => b.status === 'Occupied').length, cap === null ? 'Not configured' : beds.filter(b => b.status === 'Available').length, admissionsInRange().filter(e => deptFor(e) === dept).length, dischargesInRange().filter(e => deptFor(e) === dept).length];
      })];
      exportEnterpriseCsv('ayntria-synthetic-hospital-overview.csv', rows); return;
    }
    if (action === 'enterprise-export-beds') {
      const beds = allBeds().filter(b => (!state.bedDepartment || state.bedDepartment === 'All Departments' || b.department === state.bedDepartment) && (!state.bedStatus || state.bedStatus === 'All statuses' || b.status === state.bedStatus));
      exportEnterpriseCsv('ayntria-synthetic-bed-inventory.csv', [['Bed ID', 'Department', 'Ward', 'Status', 'Encounter reference'], ...beds.map(b => [b.id, b.department, b.ward, b.status, b.encounter?.id || ''])]); return;
    }
    if (action === 'enterprise-print-report') { window.print(); return; }
    if (action === 'enterprise-discharge-encounter') {
      const encounter = encounters.find(e => e.id === el.dataset.encounter), patient = encounter && patients.find(p => p.id === encounter.patientId);
      if (!encounter || !patient || encounter.status !== 'Admitted') return notify('Only an active synthetic encounter can be updated.');
      if (data.transfers.some(t => t.patientId === patient.id && !['Completed', 'Cancelled'].includes(t.status))) return notify('Cancel or complete this encounter’s open transfer before marking it discharged.');
      encounter.status = 'Recently Discharged'; encounter.dischargeDate = day(new Date()); patient.encounterStatus = 'Recently Discharged';
      data.dischargeOverrides[patient.id] = encounter.dischargeDate;
      noteEvent('Synthetic encounter discharged', encounter.id, `${patient.id} marked Recently Discharged by a local human demo action.`);
      save(); applyDepartmentOverrides(); renderContentPreservingFocus(); notify('Synthetic discharge recorded; demo bed occupancy recalculated.'); return;
    }
    if (action === 'enterprise-transfer-status') {
      const transfer = data.transfers.find(t => t.id === el.dataset.transfer), next = el.dataset.next;
      const allowed = { Requested: ['Approved', 'Cancelled'], Approved: ['In Progress', 'Cancelled'], 'In Progress': ['Completed', 'Cancelled'] };
      if (!transfer || !allowed[transfer.status]?.includes(next)) return notify('This transfer transition is not allowed.');
      if (next === 'Completed' && capacityFor(transfer.toDepartment) !== null && !bedsFor(transfer.toDepartment).some(b => b.status === 'Available')) return notify('No available configured demo bed remains at the destination department. Increase synthetic capacity or change a non-occupied demo bed state first.');
      transfer.status = next;
      if (next === 'Completed') {
        transfer.completedAt = new Date().toISOString();
        data.departmentOverrides[transfer.patientId] = transfer.toDepartment;
        applyDepartmentOverrides();
      }
      noteEvent('Synthetic transfer updated', transfer.id, `${transfer.patientId}: ${transfer.status} (${transfer.fromDepartment} → ${transfer.toDepartment}).`);
      save(); renderContentPreservingFocus(); notify(`Demo transfer marked ${next.toLowerCase()}.`); return;
    }
    if (action === 'enterprise-audit-page') {
      state.enterpriseAuditPage = Math.max(1, Number(el.dataset.page) || 1); renderContentPreservingFocus(); return;
    }
    if (action === 'enterprise-audit-refresh') { serverAudit = null; serverAuditError = ''; refresh(); return; }
    if (action === 'enterprise-export-flow') {
      const query = String(state.flowQuery || '').trim().toLowerCase(), dept = state.flowDepartment || 'All Departments', status = state.flowTransferStatus || 'All statuses';
      const transfers = data.transfers.filter(t => (state.flowEventType === 'All recorded activity' || state.flowEventType === 'Transfers' || !state.flowEventType) && (dept === 'All Departments' || t.fromDepartment === dept || t.toDepartment === dept) && (status === 'All statuses' || t.status === status) && withinRange(t.requestedAt) && (!query || `${t.patientId} ${t.id} ${t.encounterId} ${t.fromDepartment} ${t.toDepartment}`.toLowerCase().includes(query)));
      const headers = ['Transfer ID', 'Encounter ID', 'Patient reference', 'Origin department', 'Destination department', 'Status', 'Requested at', 'Completed at'];
      exportEnterpriseCsv('ayntria-synthetic-flow-transfers.csv', [headers, ...transfers.map(t => [t.id, t.encounterId, t.patientId, t.fromDepartment, t.toDepartment, t.status, t.requestedAt, t.completedAt || ''])]); return;
    }
    if (action === 'enterprise-audit-export') {
      const events = currentAudit();
      exportEnterpriseCsv('ayntria-demo-audit-events.csv', [['Timestamp', 'Event', 'Actor reference', 'Target', 'Description', 'Source'], ...events.map(e => [e.timestamp || e.created_at || e.at, e.event_type || e.action || e.type || 'Local event', e.actor || e.actor_id || 'Local label', e.target || e.target_id || e.resource_id || '', e.description || e.detail || JSON.stringify(e.details || ''), e.source || ''])]); return;
    }
  }
  function exportEnterpriseCsv(filename, rows) {
    const csv = rows.map(row => row.map(value => `"${String(value ?? '').replaceAll('"', '""')}"`).join(',')).join('\n');
    const anchor = document.createElement('a'); anchor.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    anchor.download = filename; anchor.click(); setTimeout(() => URL.revokeObjectURL(anchor.href), 1000); notify('Synthetic demo CSV exported.');
  }
  function handleChange(el) {
    if (el.matches('[data-enterprise-range]')) { state.enterpriseRange = el.value; renderContentPreservingFocus(); return true; }
    if (el.matches('[data-hospital-filter]')) { state.hospitalDepartment = el.value; renderContentPreservingFocus(); return true; }
    if (el.matches('[data-org-filter]')) { state.organizationStatusFilter = el.value; renderContentPreservingFocus(); return true; }
    if (el.matches('[data-flow-filter]')) { if (el.dataset.flowFilter === 'department') state.flowDepartment = el.value; if (el.dataset.flowFilter === 'encounter') state.flowEncounterStatus = el.value; if (el.dataset.flowFilter === 'transfer') state.flowTransferStatus = el.value; if (el.dataset.flowFilter === 'event') state.flowEventType = el.value; renderContentPreservingFocus(); return true; }
    if (el.matches('[data-bed-filter]')) { if (el.dataset.bedFilter === 'department') state.bedDepartment = el.value; if (el.dataset.bedFilter === 'status') state.bedStatus = el.value; renderContentPreservingFocus(); return true; }
    if (el.matches('[data-audit-source]')) { state.enterpriseAuditSource = el.value; state.enterpriseAuditPage = 1; renderContentPreservingFocus(); return true; }
    if (el.matches('[data-audit-range]')) { state.enterpriseAuditRange = el.value; state.enterpriseAuditPage = 1; renderContentPreservingFocus(); return true; }
    if (el.matches('[data-bed-id]')) {
      const bed = allBeds().find(b => b.id === el.dataset.bedId);
      if (!bed) { renderContentPreservingFocus(); return true; }
      if (bed.encounter && el.value !== 'Occupied') { notify('This demo bed is linked to an admitted synthetic encounter; it remains Occupied until the encounter record changes.'); renderContentPreservingFocus(); return true; }
      if (!bed.encounter && el.value === 'Occupied') { notify('An occupied bed must be linked to an admitted synthetic encounter.'); renderContentPreservingFocus(); return true; }
      const bedId = el.dataset.bedId; data.bedStates[bedId] = el.value; data.bedStates[`${bedId}:updated`] = new Date().toISOString();
      noteEvent('Demo bed status changed', bedId, `Bed ${bedId} status set to ${el.value}.`); save(); renderContentPreservingFocus(); notify('Synthetic bed status saved locally.'); return true;
    }
    if (el.matches('[data-dept-status]')) {
      const dept = el.dataset.deptStatus; data.departmentStatus[dept] = el.value; noteEvent('Demo department status changed', idForDept(dept), `${dept} marked ${el.value} in the demo.`); save(); renderContentPreservingFocus(); notify('Department demo status updated.'); return true;
    }
    if (el.matches('[data-module-entitlement]')) {
      const moduleId = el.dataset.moduleEntitlement; data.moduleEntitlements[moduleId] = el.checked;
      noteEvent('Demo module entitlement changed', moduleId, `${moduleId} ${el.checked ? 'selected' : 'not selected'} for the demo organization.`); save(); renderContentPreservingFocus(); notify('Demo module flag saved; it does not enforce access.'); return true;
    }
    return false;
  }
  function handleSubmit(ev) {
    const form = ev.target;
    if (!form.id?.startsWith('enterprise-') && !form.hasAttribute('data-capacity-form')) return false;
    ev.preventDefault(); const fd = new FormData(form);
    if (form.id === 'enterprise-transfer-form') {
      const p = patients.find(x => x.id === String(fd.get('patientId'))), toDepartment = String(fd.get('toDepartment') || '');
      if (!p || p.encounterStatus !== 'Admitted' || !departmentsList().includes(toDepartment) || deptFor(p) === toDepartment) return notify('Choose an admitted synthetic record and a different valid destination department.');
      if ((data.departmentStatus?.[toDepartment] || 'Active') !== 'Active') return notify('Choose an active demo department as the transfer destination.');
      if (data.transfers.some(t => t.patientId === p.id && !['Completed', 'Cancelled'].includes(t.status))) return notify('This synthetic encounter already has an open transfer request.');
      const e = encounters.find(x => x.patientId === p.id);
      data.transfers.unshift({ id: `TR-DEMO-${String(Date.now()).slice(-7)}`, patientId: p.id, encounterId: e?.id || p.encounterId, fromDepartment: deptFor(p), toDepartment, status: 'Requested', requestedAt: new Date().toISOString(), completedAt: null, actor: 'local demo operator' });
      noteEvent('Synthetic transfer requested', data.transfers[0].id, `${p.id}: ${data.transfers[0].fromDepartment} → ${toDepartment}.`); save(); renderContentPreservingFocus(); notify('Synthetic transfer request created; awaiting human demo action.'); return true;
    }
    if (form.id === 'enterprise-governance-form') {
      const note = String(fd.get('note') || '').trim(); if (!note) return notify('Add a short governance note first.');
      const item = { id: `GOV-${Date.now()}`, target: String(fd.get('target')), note, actor: 'local operator label · not authenticated', at: new Date().toISOString() };
      data.governanceNotes.unshift(item); noteEvent('Governance review note recorded', item.target, item.note); save(); renderContentPreservingFocus(); notify('Local governance note recorded; provider/model state is unchanged.'); return true;
    }
    if (form.id === 'enterprise-organization-form') {
      const name = String(fd.get('name') || '').trim(), type = String(fd.get('type') || '').trim();
      if (!name || !type) return notify('Organization name and type are required.');
      data.organization = { ...data.organization, name, type, country: String(fd.get('country') || '').trim() || 'Not configured', city: String(fd.get('city') || '').trim() || 'Not configured', contact: String(fd.get('contact') || '').trim() || 'Not configured', status: ['Active', 'Suspended'].includes(fd.get('status')) ? String(fd.get('status')) : data.organization.status || 'Active' };
      noteEvent('Demo organization profile changed', data.organization.id, `Synthetic organization profile updated: ${name} (${type}); status ${data.organization.status}.`); save(); renderContentPreservingFocus(); notify('Synthetic organization profile updated locally.'); return true;
    }
    if (form.id === 'enterprise-department-form') {
      const name = String(fd.get('name') || '').trim().replace(/\s+/g, ' ');
      if (!name || !/^[a-zA-Z0-9 &'-]{2,60}$/.test(name) || !slug(name)) return notify('Use a 2–60 character synthetic department name with letters, numbers, spaces, hyphens, or apostrophes.');
      if (departmentsList().some(d => d.toLowerCase() === name.toLowerCase() || slug(d) === slug(name))) return notify('A department with this name or route already exists.');
      data.extraDepartments.push(name); departments.push(name); data.departmentStatus[name] = 'Active';
      noteEvent('Synthetic department created', idForDept(name), `${name} added to the shared demo department list. No capacity assigned.`); save(); renderContentPreservingFocus(); notify('Synthetic department created and shared across modules.'); return true;
    }
    if (form.id === 'enterprise-user-form') {
      data.demoUserRole = String(fd.get('role')); data.demoUserStatus = String(fd.get('status')); data.demoUserDepartment = String(fd.get('department') || 'Not assigned');
      noteEvent('Demo user profile changed', 'USR-DEMO-01', `Role: ${data.demoUserRole}; department: ${data.demoUserDepartment}; status: ${data.demoUserStatus}. Not enforced.`); save(); renderContentPreservingFocus(); notify('Demo user profile updated; no access controls changed.'); return true;
    }
    if (form.id === 'enterprise-plan-form') {
      data.plan = String(fd.get('plan')); noteEvent('Demo plan changed', data.organization.id, `Plan label set to ${data.plan}; no subscription or billing created.`); save(); renderContentPreservingFocus(); notify('Demo plan label saved.'); return true;
    }
    if (form.hasAttribute('data-capacity-form')) {
      updateCapacity(form.dataset.capacityForm, fd.get('capacity')); renderContentPreservingFocus(); return true;
    }
    return false;
  }
  async function refresh() {
    const route = activeRoute();
    if (!route.startsWith('/admin/audit') || auditLoading || serverAudit !== null) return;
    auditLoading = true;
    try {
      const result = await apiRequest('/api/audit'); serverAudit = Array.isArray(result.events) ? result.events : []; serverAuditError = '';
    } catch (error) { serverAudit = []; serverAuditError = error.message || 'API unavailable'; }
    finally { auditLoading = false; }
    if (activeRoute() === route) renderContentPreservingFocus();
  }
  function syncStatus() {
    if (activeRoute().startsWith('/admin/audit')) refresh();
  }
  window.AyntriaEnterprise = {
    isRoute, moduleForRoute, navigation, title, headerContext, render, handleAction, handleChange, handleSubmit, syncStatus,
    prepareSharedData: applyDepartmentOverrides, snapshot: sharedDomainSnapshot, departmentSlug: slug, departmentNames: departmentsList, navigationKey
  };
})();
