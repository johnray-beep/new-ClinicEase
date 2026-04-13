// ── appointments.js — appointments page ──────────────────────────────────────

// ── DATE LIMITS HELPER ────────────────────────────
// Allowed range: today → exactly 1 month from today
function getApptDateLimits() {
    const today   = new Date();
    const minDate = today.toISOString().split('T')[0];
    const maxD    = new Date(today.getFullYear(), today.getMonth() + 1, today.getDate());
    const maxDate = maxD.toISOString().split('T')[0];
    return { minDate, maxDate };
}

function applyApptDateLimits(inputId) {
    const input = document.getElementById(inputId);
    if (!input) return;
    const { minDate, maxDate } = getApptDateLimits();
    input.min = minDate;
    input.max = maxDate;
}

// ── CALENDAR ──────────────────────────────────────
const _now = new Date();
let calDate = new Date(_now.getFullYear(), _now.getMonth(), 1);

function renderCalendar() {
    const months = ['January','February','March','April','May','June','July','August','September','October','November','December'];
    document.getElementById('cal-month-label').textContent = `${months[calDate.getMonth()]} ${calDate.getFullYear()}`;

    const days  = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
    const first = new Date(calDate.getFullYear(), calDate.getMonth(), 1);
    const last  = new Date(calDate.getFullYear(), calDate.getMonth() + 1, 0);
    const today = new Date();
    const { minDate, maxDate } = getApptDateLimits();

    const relevantAppts = currentRole === 'patient'
        ? appointments.filter(a => a.patientAccountId === currentAccountId)
        : appointments;
    const apptDates = new Set(relevantAppts.map(a => a.date));

    let h = days.map(d => `<div class="cal-day-label">${d}</div>`).join('');
    for (let i = 0; i < first.getDay(); i++) h += `<div class="cal-day other-month"></div>`;

    for (let d = 1; d <= last.getDate(); d++) {
        const ds      = `${calDate.getFullYear()}-${String(calDate.getMonth()+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
        const iT      = today.getDate() === d && today.getMonth() === calDate.getMonth() && today.getFullYear() === calDate.getFullYear();
        const inRange = ds >= minDate && ds <= maxDate;

        if (inRange) {
            // Clickable days within the bookable range
            h += `<div
                    class="cal-day ${iT ? 'today' : ''} cal-day-selectable"
                    onclick="showDaySlots('${ds}')"
                    style="cursor:pointer;"
                    title="View available times for ${ds}"
                  >${d}${apptDates.has(ds) ? '<div class="cal-appt-dot"></div>' : ''}</div>`;
        } else {
            // Past or too-far-future — greyed out, not clickable
            h += `<div
                    class="cal-day ${iT ? 'today' : ''}"
                    style="opacity:0.32;cursor:not-allowed;"
                  >${d}${apptDates.has(ds) ? '<div class="cal-appt-dot"></div>' : ''}</div>`;
        }
    }
    document.getElementById('cal-grid').innerHTML = h;
}

function calNav(dir) {
    calDate = new Date(calDate.getFullYear(), calDate.getMonth() + dir, 1);
    renderCalendar();
}

// ── DAY SLOTS MODAL ───────────────────────────────
const CLINIC_START_H = 8;   // 08:00 AM
const CLINIC_END_H   = 17;  // last slot starts at 04:30 PM
const SLOT_INTERVAL  = 30;  // minutes per slot

function generateTimeSlots() {
    const slots = [];
    for (let h = CLINIC_START_H; h < CLINIC_END_H; h++) {
        for (let m = 0; m < 60; m += SLOT_INTERVAL) {
            slots.push(`${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}`);
        }
    }
    return slots;
}

function formatSlotLabel(t) {
    const [h, m] = t.split(':').map(Number);
    const period = h >= 12 ? 'PM' : 'AM';
    return `${h % 12 || 12}:${String(m).padStart(2,'0')} ${period}`;
}

// Inject the day-slots modal into the DOM the first time it's needed
function ensureDaySlotsModal() {
    if (document.getElementById('modal-day-slots')) return;
    const el = document.createElement('div');
    el.id        = 'modal-day-slots';
    el.className = 'modal-overlay';
    el.style.cssText = 'display:none;position:fixed;inset:0;background:rgba(0,0,0,0.45);z-index:1000;align-items:center;justify-content:center;';
    el.innerHTML = `
        <div class="modal" style="max-width:460px;width:94%;max-height:88vh;overflow-y:auto;">
            <div class="modal-header">
                <h3 class="modal-title" id="day-slots-title">Available Times</h3>
                <button class="modal-close" onclick="closeModal('modal-day-slots')">✕</button>
            </div>
            <div id="day-slots-body" style="padding-bottom:8px;"></div>
        </div>`;
    document.body.appendChild(el);
}

function showDaySlots(dateStr) {
    ensureDaySlotsModal();

    const allSlots    = generateTimeSlots();
    // Consider any slot with a non-Denied appointment as booked
    const bookedSlots = new Set(
        appointments
            .filter(a => a.date === dateStr && a.status !== 'Denied')
            .map(a => a.time)
    );

    const [yr, mo, dy] = dateStr.split('-').map(Number);
    const months       = ['January','February','March','April','May','June','July','August','September','October','November','December'];
    const dateLabel    = `${months[mo - 1]} ${dy}, ${yr}`;
    const freeCount    = allSlots.filter(s => !bookedSlots.has(s)).length;

    document.getElementById('day-slots-title').textContent = `🗓️ ${dateLabel}`;
    document.getElementById('day-slots-body').innerHTML = `

        <!-- Availability summary -->
        <div style="display:flex;align-items:center;gap:10px;padding:0 20px 14px;flex-wrap:wrap;">
            <span style="background:#d1fae5;color:#065f46;font-size:12px;font-weight:600;padding:4px 10px;border-radius:99px;">
                ✅ ${freeCount} Available
            </span>
            <span style="background:#fee2e2;color:#991b1b;font-size:12px;font-weight:600;padding:4px 10px;border-radius:99px;">
                🚫 ${allSlots.length - freeCount} Booked
            </span>
            <span style="font-size:12px;color:var(--muted);">Tap a free slot to book it.</span>
        </div>

        <!-- Slot grid -->
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;padding:0 20px 20px;">
            ${allSlots.map(slot => {
                const booked = bookedSlots.has(slot);
                return `
                <button
                    onclick="${booked ? '' : `bookSlot('${dateStr}','${slot}')`}"
                    ${booked ? 'disabled' : ''}
                    title="${booked ? 'This slot is already booked' : 'Book ' + formatSlotLabel(slot)}"
                    style="
                        padding:11px 6px;border-radius:10px;font-size:12px;font-weight:600;
                        border:1.5px solid ${booked ? 'var(--border,#e2e8f0)' : 'var(--teal,#0d9488)'};
                        background:${booked ? 'var(--bg,#f8fafc)' : '#f0fdf9'};
                        color:${booked ? 'var(--muted,#94a3b8)' : 'var(--teal,#0d9488)'};
                        cursor:${booked ? 'not-allowed' : 'pointer'};
                        opacity:${booked ? '0.5' : '1'};
                        transition:background .15s;
                        ${booked ? '' : 'box-shadow:0 1px 4px rgba(13,148,136,.15);'}
                    "
                    ${booked ? '' : `onmouseover="this.style.background='#ccfbf1'" onmouseout="this.style.background='#f0fdf9'"`}
                >
                    ${formatSlotLabel(slot)}
                    ${booked ? '<br><span style="font-size:10px;font-weight:400;">Booked</span>' : ''}
                </button>`;
            }).join('')}
        </div>

        <!-- Legend -->
        <div style="display:flex;gap:16px;padding:0 20px 8px;font-size:11px;color:var(--muted);">
            <span style="display:flex;align-items:center;gap:5px;">
                <span style="width:12px;height:12px;border-radius:3px;background:#f0fdf9;border:1.5px solid var(--teal,#0d9488);display:inline-block;"></span>
                Available
            </span>
            <span style="display:flex;align-items:center;gap:5px;">
                <span style="width:12px;height:12px;border-radius:3px;background:var(--bg,#f8fafc);border:1.5px solid var(--border,#e2e8f0);display:inline-block;"></span>
                Booked
            </span>
        </div>`;

    openModal('modal-day-slots');
}

// Pre-fills and opens the appointment booking modal with chosen date + time
function bookSlot(dateStr, time) {
    closeModal('modal-day-slots');
    setTimeout(() => {
        applyApptDateLimits('appt-date');
        const di = document.getElementById('appt-date');
        const ti = document.getElementById('appt-time');
        if (di) di.value = dateStr;
        if (ti) ti.value = time;
        if (currentRole !== 'patient') populatePatientSelect();
        openModal('modal-appt');
    }, 180);
}

// ── STATUS FILTER TABS ────────────────────────────
function filterAppts(status) {
    currentApptFilter = status;
    document.querySelectorAll('.appt-tab').forEach(btn =>
        btn.classList.toggle('active', btn.dataset.status === status)
    );
    renderAppointments();
}

// ── RENDER APPOINTMENT LIST ───────────────────────
function renderAppointments() {
    const badgeClass = s =>
        s === 'Confirmed'   ? 'badge-green' :
        s === 'Pending'     ? 'badge-amber' :
        s === 'Denied'      ? 'badge-red'   : 'badge-blue';

    let rows = currentRole === 'patient'
        ? appointments.filter(a => a.patientAccountId === currentAccountId)
        : [...appointments];

    if (currentApptFilter !== 'all') rows = rows.filter(a => a.status === currentApptFilter);

    document.getElementById('appts-tbody').innerHTML = rows.length
        ? rows.map(a => `
            <tr>
                <td><strong>${a.patient}</strong></td>
                <td>${a.date}</td>
                <td>${a.time}</td>
                <td style="max-width:140px;font-size:12px;color:var(--muted)">${a.notes || '—'}</td>
                <td><span class="badge ${badgeClass(a.status)}">${a.status}</span></td>
                <td>
                    <div style="display:flex;gap:6px;flex-wrap:wrap;">
                        ${currentRole !== 'patient' ? `
                            ${a.status === 'Pending' ? `
                                <button class="btn btn-teal btn-sm" onclick="confirmAppt('${a.docId}')">Confirm</button>
                                <button class="btn btn-red btn-sm"  onclick="denyAppt('${a.docId}')">Deny</button>
                            ` : ''}
                            <button class="btn btn-outline btn-sm" onclick="openReschedule('${a.docId}')">Reschedule</button>
                            <button class="btn btn-red btn-sm"     onclick="deleteAppt('${a.docId}')">Cancel</button>
                        ` : `
                            <span style="color:var(--muted);font-size:12px;">
                                ${a.status === 'Pending'     ? '⏳ Waiting for approval' :
                                  a.status === 'Confirmed'   ? '✅ Approved'             :
                                  a.status === 'Denied'      ? '❌ Denied'               : '🔄 Rescheduled'}
                            </span>
                        `}
                    </div>
                </td>
            </tr>`).join('')
        : `<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:24px;">
               No ${currentApptFilter === 'all' ? '' : currentApptFilter.toLowerCase()} appointments found.
           </td></tr>`;
}

// ── ADD APPOINTMENT ───────────────────────────────
function populatePatientSelect() {
    const patientAccounts = accounts.filter(a => a.role.toLowerCase() === 'patient' && a.status === 'Active');
    document.getElementById('appt-patient').innerHTML = patientAccounts.length
        ? patientAccounts.map(a =>
            `<option value="${a.fname} ${a.lname}" data-id="${a.docId}">${a.fname} ${a.lname}</option>`
          ).join('')
        : '<option disabled>No active patients found</option>';
    // Always enforce date limits when the modal is opened
    applyApptDateLimits('appt-date');
}

async function addAppointment() {
    let patient, patientAccountId;

    if (currentRole === 'patient') {
        patient          = currentUser;
        patientAccountId = currentAccountId;
    } else {
        const select         = document.getElementById('appt-patient');
        const selectedOption = select.options[select.selectedIndex];
        patient              = selectedOption.value;
        patientAccountId     = selectedOption.dataset.id;
    }

    const date  = document.getElementById('appt-date').value;
    const time  = document.getElementById('appt-time').value;
    const notes = document.getElementById('appt-notes').value;

    if (!patient || !date || !time) { alert('Please fill all fields.'); return; }

    // ── Server-side date range guard ─────────────
    const { minDate, maxDate } = getApptDateLimits();
    if (date < minDate) { alert('You cannot book an appointment in the past. Please select today or a future date.'); return; }
    if (date > maxDate) { alert('Appointments can only be booked up to 1 month in advance.'); return; }

    const { collection, addDoc, serverTimestamp } = window.firebaseFns;
    try {
        await addDoc(collection(window.db, 'appointments'), {
            patient, date, time, notes,
            status:           'Pending',
            patientAccountId,
            timestamp:        serverTimestamp(),
        });
        await saveNotification({ icon: '📅', color: '#fef3c7', title: 'New Appointment Request',  body: `${patient} requested an appointment on ${date} at ${time}.`,  target: 'admin-staff', page: 'appointments' });
        await saveNotification({ icon: '📌', color: '#d1fae5', title: 'Appointment Request Sent', body: `Your request for ${date} at ${time} is pending approval.`,     target: 'patient', patientName: patient, page: 'appointments' });
        closeModal('modal-appt');
        ['appt-date','appt-time','appt-notes'].forEach(id => document.getElementById(id).value = '');
        alert('Appointment request submitted!');
    } catch (e) { console.error('Error adding appointment:', e); alert('Failed to submit appointment.'); }
}

// ── DELETE ────────────────────────────────────────
async function deleteAppt(docId) {
    if (!confirm('Cancel this appointment?')) return;
    const { doc, deleteDoc } = window.firebaseFns;
    try { await deleteDoc(doc(window.db, 'appointments', docId)); }
    catch (e) { console.error('Error cancelling appointment:', e); alert('Failed to cancel appointment.'); }
}

// ── RESCHEDULE ────────────────────────────────────
function openReschedule(docId) {
    const a = appointments.find(x => x.docId === docId); if (!a) return;
    document.getElementById('reschedule-docid').value = docId;
    document.getElementById('reschedule-date').value  = a.date;
    document.getElementById('reschedule-time').value  = a.time;
    // Enforce date limits on the reschedule picker too
    applyApptDateLimits('reschedule-date');
    openModal('modal-reschedule');
}

async function saveReschedule() {
    const docId = document.getElementById('reschedule-docid').value;
    const nd    = document.getElementById('reschedule-date').value;
    const nt    = document.getElementById('reschedule-time').value;
    if (!nd || !nt) { alert('Please fill in both date and time.'); return; }

    // ── Date range guard ─────────────────────────
    const { minDate, maxDate } = getApptDateLimits();
    if (nd < minDate) { alert('You cannot reschedule to a past date. Please select today or a future date.'); return; }
    if (nd > maxDate) { alert('Appointments can only be rescheduled up to 1 month in advance.'); return; }

    const { doc, updateDoc } = window.firebaseFns;
    try {
        await updateDoc(doc(window.db, 'appointments', docId), { date: nd, time: nt, status: 'Rescheduled' });
        const a = appointments.find(x => x.docId === docId);
        if (a) await saveNotification({ icon: '🔄', color: '#fef3c7', title: 'Appointment Rescheduled', body: `Your appointment has been rescheduled to ${nd} at ${nt}.`, target: 'patient', patientName: a.patient, page: 'appointments' });
        closeModal('modal-reschedule');
    } catch (e) { console.error('Error rescheduling:', e); alert('Failed to reschedule appointment.'); }
}

// ── CONFIRM / DENY ────────────────────────────────
async function confirmAppt(docId) {
    const a = appointments.find(x => x.docId === docId); if (!a) return;
    const { doc, updateDoc } = window.firebaseFns;
    try {
        await updateDoc(doc(window.db, 'appointments', docId), { status: 'Confirmed' });
        await saveNotification({ icon: '✅', color: '#d1fae5', title: 'Appointment Confirmed', body: `Your appointment on ${a.date} at ${a.time} has been confirmed.`, target: 'patient', patientName: a.patient, page: 'appointments' });
    } catch (e) { console.error('Error confirming:', e); alert('Failed to confirm appointment.'); }
}

async function denyAppt(docId) {
    const a = appointments.find(x => x.docId === docId); if (!a) return;
    const { doc, updateDoc } = window.firebaseFns;
    try {
        await updateDoc(doc(window.db, 'appointments', docId), { status: 'Denied' });
        await saveNotification({ icon: '❌', color: '#fee2e2', title: 'Appointment Denied', body: `Your appointment on ${a.date} at ${a.time} was denied.`, target: 'patient', patientName: a.patient, page: 'appointments' });
    } catch (e) { console.error('Error denying:', e); alert('Failed to deny appointment.'); }
}