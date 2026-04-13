// ── accounts.js — manage accounts page ───────────────────────────────────────

// ── ROLE FILTER PILLS ─────────────────────────────
function setRoleFilter(role, el) {
    currentRoleFilter = role;
    document.querySelectorAll('#role-filter-bar .appt-tab')
        .forEach(b => b.classList.remove('active'));
    el.classList.add('active');
    const searchVal = document.querySelector('#page-accounts .search-input')?.value || '';
    renderAccounts(searchVal);
}

// ── RENDER ────────────────────────────────────────
function renderAccounts(f = '') {
    const fl = f.toLowerCase();

    const matchText = a => `${a.fname} ${a.lname} ${a.username} ${a.role}`.toLowerCase().includes(fl);
    const matchRole = a => currentRoleFilter === 'all' || a.role.toLowerCase() === currentRoleFilter;

    const rows = accounts.filter(a => matchText(a) && matchRole(a));

    // Update live counts on each pill
    const counts = {
        all:     accounts.filter(matchText).length,
        admin:   accounts.filter(a => matchText(a) && a.role.toLowerCase() === 'admin').length,
        staff:   accounts.filter(a => matchText(a) && a.role.toLowerCase() === 'staff').length,
        patient: accounts.filter(a => matchText(a) && a.role.toLowerCase() === 'patient').length,
    };
    const pillLabels = { all: 'All', admin: '🛡️ Admin', staff: '👨‍⚕️ Staff', patient: '🧑 Patient' };
    Object.entries(counts).forEach(([role, count]) => {
        const btn = document.querySelector(`#role-filter-bar [data-role="${role}"]`);
        if (btn) btn.innerHTML = `${pillLabels[role]} <span class="role-count">${count}</span>`;
    });

    document.getElementById('accounts-tbody').innerHTML = rows.length
        ? rows.map(a => `
            <tr>
                <td>
                    <div style="display:flex;align-items:center;gap:10px;">
                        <div class="user-avatar" style="width:32px;height:32px;font-size:12px;">${a.fname[0]}${a.lname[0]}</div>
                        <div>
                            <strong>${a.fname} ${a.lname}</strong>
                            ${a.email ? `<div style="font-size:11px;color:var(--muted);">${a.email}</div>` : '<div style="font-size:11px;color:#f59e0b;">⚠ No email set</div>'}
                        </div>
                    </div>
                </td>
                <td>${a.username}</td>
                <td><span class="badge ${a.role === 'Admin' ? 'badge-purple' : a.role === 'Staff' ? 'badge-blue' : 'badge-teal'}">${a.role}</span></td>
                <td><span class="badge ${a.status === 'Active' ? 'badge-green' : 'badge-red'}">${a.status}</span></td>
                <td style="display:flex;gap:6px;flex-wrap:wrap;">
                    <button class="btn btn-outline btn-sm" onclick="editAccount('${a.docId}')">Edit</button>
                    <button class="btn btn-outline btn-sm" onclick="toggleStatus('${a.docId}')">${a.status === 'Active' ? 'Deactivate' : 'Activate'}</button>
                    ${a.email
                        ? `<button class="btn btn-sm" style="background:#eff6ff;color:#1d4ed8;border:1px solid #bfdbfe;" onclick="adminSendResetEmail('${a.docId}')">📧 Reset PW</button>`
                        : `<button class="btn btn-sm" style="background:#f1f5f9;color:var(--muted);border:1px solid var(--border);cursor:not-allowed;" disabled title="No email on file">📧 No Email</button>`
                    }
                    <button class="btn btn-red btn-sm" onclick="deleteAccount('${a.docId}')">Delete</button>
                </td>
            </tr>`).join('')
        : '<tr><td colspan="5" style="text-align:center;color:var(--muted);padding:20px 0;">No accounts found</td></tr>';
}

function filterAccounts(v) { renderAccounts(v); }

// ── ADD ───────────────────────────────────────────
async function addAccount() {
    const fn  = document.getElementById('acc-fname').value.trim();
    const ln  = document.getElementById('acc-lname').value.trim();
    const un  = document.getElementById('acc-username').value.trim();
    const em  = document.getElementById('acc-email').value.trim();
    const pw  = document.getElementById('acc-pass').value.trim();
    const cpw = document.getElementById('acc-cpass').value.trim();

    if (!fn || !ln || !un || !pw) { alert('Please fill all required fields including password.'); return; }
    if (pw !== cpw)               { alert('Passwords do not match.'); return; }
    if (em && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) { alert('Please enter a valid email address.'); return; }
    if (accounts.find(a => a.username === un)) { alert('Username already exists.'); return; }

    const { setDoc, doc } = window.firebaseFns;
    try {
        await setDoc(doc(window.db, 'accounts', un), {
            fname:  fn,
            lname:  ln,
            username: un,
            password: pw,    // In production, hash this before storing
            email:  em || null,
            role:   document.getElementById('acc-role').value,
            status: document.getElementById('acc-status').value,
        });
        await loadAccounts();
        renderAccounts(); buildContacts(); renderMessages();
        closeModal('modal-account');
        ['acc-fname','acc-lname','acc-username','acc-email','acc-pass','acc-cpass'].forEach(id => document.getElementById(id).value = '');
        alert(`Account created!\nUsername: ${un}\nA temporary password has been set.`);
    } catch (e) { console.error('Error creating account:', e); alert('Failed to create account. Please try again.'); }
}

// ── EDIT ──────────────────────────────────────────
function editAccount(docId) {
    const a = accounts.find(a => a.docId === docId); if (!a) return;
    document.getElementById('edit-acc-docid').value    = docId;
    document.getElementById('edit-acc-fname').value    = a.fname;
    document.getElementById('edit-acc-lname').value    = a.lname;
    document.getElementById('edit-acc-username').value = a.username;
    document.getElementById('edit-acc-email').value    = a.email || '';
    document.getElementById('edit-acc-role').value     = a.role;
    document.getElementById('edit-acc-status').value   = a.status;
    openModal('modal-edit-account');
}

async function saveEditAccount() {
    const docId  = document.getElementById('edit-acc-docid').value;
    const fn     = document.getElementById('edit-acc-fname').value.trim();
    const ln     = document.getElementById('edit-acc-lname').value.trim();
    const un     = document.getElementById('edit-acc-username').value.trim();
    const em     = document.getElementById('edit-acc-email').value.trim();

    if (!fn || !ln || !un) { alert('Please fill in First Name, Last Name, and Username.'); return; }
    if (em && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) { alert('Please enter a valid email address.'); return; }
    if (accounts.find(a => a.username === un && a.docId !== docId)) { alert('Username already taken by another account.'); return; }

    const { doc, updateDoc } = window.firebaseFns;
    try {
        const updates = {
            fname:    fn,
            lname:    ln,
            username: un,
            email:    em || null,
            role:     document.getElementById('edit-acc-role').value,
            status:   document.getElementById('edit-acc-status').value,
        };
        await updateDoc(doc(window.db, 'accounts', docId), updates);
        await loadAccounts();
        if (docId === currentAccountId) {
            currentUser = `${fn} ${ln}`;
            document.getElementById('user-name-sb').textContent   = currentUser;
            document.getElementById('user-avatar-sb').textContent = currentUser.substring(0, 2).toUpperCase();
        }
        renderAccounts(); buildContacts(); renderMessages();
        closeModal('modal-edit-account');
        alert('Account updated successfully!');
    } catch (e) { console.error('Error updating account:', e); alert('Failed to update account. Please try again.'); }
}

// ── ADMIN: SEND PASSWORD RESET EMAIL ─────────────
async function adminSendResetEmail(docId) {
    const a = accounts.find(a => a.docId === docId);
    if (!a || !a.email) { alert('This account has no email address on file.'); return; }
    if (!confirm(`Send a password reset email to ${a.email}?`)) return;

    // Generate a 6-digit reset code
    const resetCode = Math.floor(100000 + Math.random() * 900000).toString();
    const expiry    = Date.now() + 30 * 60 * 1000; // 30 minutes

    const { doc, updateDoc } = window.firebaseFns;
    try {
        await updateDoc(doc(window.db, 'accounts', docId), {
            resetCode,
            resetCodeExpiry: expiry,
        });

        // Send via EmailJS
        await sendResetEmail(a.email, `${a.fname} ${a.lname}`, resetCode);
        alert(`✅ Password reset code sent to ${a.email}.\nThe code expires in 30 minutes.`);
    } catch (e) {
        console.error('Error sending reset email:', e);
        alert('Failed to send reset email. Check your EmailJS configuration in State.js.');
    }
}

// ── EmailJS HELPER ────────────────────────────────
async function sendResetEmail(toEmail, toName, resetCode) {
    if (!window.emailjs) { throw new Error('EmailJS not loaded.'); }
    await window.emailjs.send(
        EMAILJS_CONFIG.serviceId,
        EMAILJS_CONFIG.resetTemplateId,
        {
            to_email:   toEmail,
            to_name:    toName,
            reset_code: resetCode,
            app_name:   'ClinicEase',
        }
    );
}

// ── DELETE ────────────────────────────────────────
async function deleteAccount(docId) {
    if (docId === currentAccountId) { alert('You cannot delete your own account while logged in.'); return; }
    if (!confirm('Delete this account?')) return;
    const { doc, deleteDoc } = window.firebaseFns;
    try {
        await deleteDoc(doc(window.db, 'accounts', docId));
        await loadAccounts(); renderAccounts(); buildContacts(); renderMessages();
    } catch (e) { console.error('Error deleting account:', e); alert('Failed to delete account.'); }
}

// ── TOGGLE STATUS ─────────────────────────────────
async function toggleStatus(docId) {
    if (docId === currentAccountId) { alert('You cannot deactivate your own account.'); return; }
    const a = accounts.find(a => a.docId === docId); if (!a) return;
    const { doc, updateDoc } = window.firebaseFns;
    try {
        await updateDoc(doc(window.db, 'accounts', docId), { status: a.status === 'Active' ? 'Inactive' : 'Active' });
        await loadAccounts(); renderAccounts(); buildContacts(); renderMessages();
    } catch (e) { console.error('Error updating status:', e); alert('Failed to update status.'); }
}
// ── accounts.js — manage accounts page ───────────────────────────────────────

// ── ROLE FILTER PILLS ─────────────────────────────
function setRoleFilter(role, el) {
    currentRoleFilter = role;
    document.querySelectorAll('#role-filter-bar .appt-tab')
        .forEach(b => b.classList.remove('active'));
    el.classList.add('active');
    const searchVal = document.querySelector('#page-accounts .search-input')?.value || '';
    renderAccounts(searchVal);
}

// ── RENDER ────────────────────────────────────────
function renderAccounts(f = '') {
    const fl = f.toLowerCase();

    const matchText = a => `${a.fname} ${a.lname} ${a.username} ${a.role}`.toLowerCase().includes(fl);
    const matchRole = a => currentRoleFilter === 'all' || a.role.toLowerCase() === currentRoleFilter;

    const rows = accounts.filter(a => matchText(a) && matchRole(a));

    // Update live counts on each pill
    const counts = {
        all:     accounts.filter(matchText).length,
        admin:   accounts.filter(a => matchText(a) && a.role.toLowerCase() === 'admin').length,
        staff:   accounts.filter(a => matchText(a) && a.role.toLowerCase() === 'staff').length,
        patient: accounts.filter(a => matchText(a) && a.role.toLowerCase() === 'patient').length,
    };
    const pillLabels = { all: 'All', admin: '🛡️ Admin', staff: '👨‍⚕️ Staff', patient: '🧑 Patient' };
    Object.entries(counts).forEach(([role, count]) => {
        const btn = document.querySelector(`#role-filter-bar [data-role="${role}"]`);
        if (btn) btn.innerHTML = `${pillLabels[role]} <span class="role-count">${count}</span>`;
    });

    document.getElementById('accounts-tbody').innerHTML = rows.length
        ? rows.map(a => `
            <tr>
                <td>
                    <div style="display:flex;align-items:center;gap:10px;">
                        <div class="user-avatar" style="width:32px;height:32px;font-size:12px;">${a.fname[0]}${a.lname[0]}</div>
                        <div>
                            <strong>${a.fname} ${a.lname}</strong>
                            ${a.email ? `<div style="font-size:11px;color:var(--muted);">${a.email}</div>` : '<div style="font-size:11px;color:#f59e0b;">⚠ No email set</div>'}
                        </div>
                    </div>
                </td>
                <td>${a.username}</td>
                <td><span class="badge ${a.role === 'Admin' ? 'badge-purple' : a.role === 'Staff' ? 'badge-blue' : 'badge-teal'}">${a.role}</span></td>
                <td><span class="badge ${a.status === 'Active' ? 'badge-green' : 'badge-red'}">${a.status}</span></td>
                <td style="display:flex;gap:6px;flex-wrap:wrap;">
                    <button class="btn btn-outline btn-sm" onclick="editAccount('${a.docId}')">Edit</button>
                    <button class="btn btn-outline btn-sm" onclick="toggleStatus('${a.docId}')">${a.status === 'Active' ? 'Deactivate' : 'Activate'}</button>
                    ${a.email
                        ? `<button class="btn btn-sm" style="background:#eff6ff;color:#1d4ed8;border:1px solid #bfdbfe;" onclick="adminSendResetEmail('${a.docId}')">📧 Reset PW</button>`
                        : `<button class="btn btn-sm" style="background:#f1f5f9;color:var(--muted);border:1px solid var(--border);cursor:not-allowed;" disabled title="No email on file">📧 No Email</button>`
                    }
                    <button class="btn btn-red btn-sm" onclick="deleteAccount('${a.docId}')">Delete</button>
                </td>
            </tr>`).join('')
        : '<tr><td colspan="5" style="text-align:center;color:var(--muted);padding:20px 0;">No accounts found</td></tr>';
}

function filterAccounts(v) { renderAccounts(v); }

// ── ADD ───────────────────────────────────────────
async function addAccount() {
    const fn  = document.getElementById('acc-fname').value.trim();
    const ln  = document.getElementById('acc-lname').value.trim();
    const un  = document.getElementById('acc-username').value.trim();
    const em  = document.getElementById('acc-email').value.trim();
    const pw  = document.getElementById('acc-pass').value.trim();
    const cpw = document.getElementById('acc-cpass').value.trim();

    if (!fn || !ln || !un || !pw) { alert('Please fill all required fields including password.'); return; }
    if (pw !== cpw)               { alert('Passwords do not match.'); return; }
    if (em && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) { alert('Please enter a valid email address.'); return; }
    if (accounts.find(a => a.username === un)) { alert('Username already exists.'); return; }

    const { setDoc, doc } = window.firebaseFns;
    try {
        await setDoc(doc(window.db, 'accounts', un), {
            fname:  fn,
            lname:  ln,
            username: un,
            password: pw,    // In production, hash this before storing
            email:  em || null,
            role:   document.getElementById('acc-role').value,
            status: document.getElementById('acc-status').value,
        });
        await loadAccounts();
        renderAccounts(); buildContacts(); renderMessages();
        closeModal('modal-account');
        ['acc-fname','acc-lname','acc-username','acc-email','acc-pass','acc-cpass'].forEach(id => document.getElementById(id).value = '');
        alert(`Account created!\nUsername: ${un}\nA temporary password has been set.`);
    } catch (e) { console.error('Error creating account:', e); alert('Failed to create account. Please try again.'); }
}

// ── EDIT ──────────────────────────────────────────
function editAccount(docId) {
    const a = accounts.find(a => a.docId === docId); if (!a) return;
    document.getElementById('edit-acc-docid').value     = docId;
    document.getElementById('edit-acc-fname').value     = a.fname;
    document.getElementById('edit-acc-lname').value     = a.lname;
    document.getElementById('edit-acc-username').value  = a.username;
    document.getElementById('edit-acc-email').value     = a.email || '';
    document.getElementById('edit-acc-role').value      = a.role;
    document.getElementById('edit-acc-status').value    = a.status;
    openModal('modal-edit-account');
}

async function saveEditAccount() {
    const docId  = document.getElementById('edit-acc-docid').value;
    const fn     = document.getElementById('edit-acc-fname').value.trim();
    const ln     = document.getElementById('edit-acc-lname').value.trim();
    const un     = document.getElementById('edit-acc-username').value.trim();
    const em     = document.getElementById('edit-acc-email').value.trim();

    if (!fn || !ln || !un) { alert('Please fill in First Name, Last Name, and Username.'); return; }
    if (em && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) { alert('Please enter a valid email address.'); return; }
    if (accounts.find(a => a.username === un && a.docId !== docId)) { alert('Username already taken by another account.'); return; }

    const { doc, updateDoc } = window.firebaseFns;
    try {
        const updates = {
            fname:    fn,
            lname:    ln,
            username: un,
            email:    em || null,
            role:     document.getElementById('edit-acc-role').value,
            status:   document.getElementById('edit-acc-status').value,
        };
        await updateDoc(doc(window.db, 'accounts', docId), updates);
        await loadAccounts();
        if (docId === currentAccountId) {
            currentUser = `${fn} ${ln}`;
            document.getElementById('user-name-sb').textContent   = currentUser;
            document.getElementById('user-avatar-sb').textContent = currentUser.substring(0, 2).toUpperCase();
        }
        renderAccounts(); buildContacts(); renderMessages();
        closeModal('modal-edit-account');
        alert('Account updated successfully!');
    } catch (e) { console.error('Error updating account:', e); alert('Failed to update account. Please try again.'); }
}

// ── ADMIN: SEND PASSWORD RESET EMAIL ─────────────
async function adminSendResetEmail(docId) {
    const a = accounts.find(a => a.docId === docId);
    if (!a || !a.email) { alert('This account has no email address on file.'); return; }
    if (!confirm(`Send a password reset email to ${a.email}?`)) return;

    // Generate a 6-digit reset code
    const resetCode = Math.floor(100000 + Math.random() * 900000).toString();
    const expiry    = Date.now() + 30 * 60 * 1000; // 30 minutes

    const { doc, updateDoc } = window.firebaseFns;
    try {
        await updateDoc(doc(window.db, 'accounts', docId), {
            resetCode,
            resetCodeExpiry: expiry,
        });

        // Send via EmailJS
        await sendResetEmail(a.email, `${a.fname} ${a.lname}`, resetCode);
        alert(`✅ Password reset code sent to ${a.email}.\nThe code expires in 30 minutes.`);
    } catch (e) {
        console.error('Error sending reset email:', e);
        alert('Failed to send reset email. Check your EmailJS configuration in State.js.');
    }
}

// ── EmailJS HELPER ────────────────────────────────
async function sendResetEmail(toEmail, toName, resetCode) {
    if (!window.emailjs) { throw new Error('EmailJS not loaded.'); }
    await window.emailjs.send(
        EMAILJS_CONFIG.serviceId,
        EMAILJS_CONFIG.resetTemplateId,
        {
            to_email:   toEmail,
            to_name:    toName,
            reset_code: resetCode,
            app_name:   'ClinicEase',
        }
    );
}

// ── DELETE ────────────────────────────────────────
async function deleteAccount(docId) {
    if (docId === currentAccountId) { alert('You cannot delete your own account while logged in.'); return; }
    if (!confirm('Delete this account?')) return;
    const { doc, deleteDoc } = window.firebaseFns;
    try {
        await deleteDoc(doc(window.db, 'accounts', docId));
        await loadAccounts(); renderAccounts(); buildContacts(); renderMessages();
    } catch (e) { console.error('Error deleting account:', e); alert('Failed to delete account.'); }
}

// ── TOGGLE STATUS ─────────────────────────────────
async function toggleStatus(docId) {
    if (docId === currentAccountId) { alert('You cannot deactivate your own account.'); return; }
    const a = accounts.find(a => a.docId === docId); if (!a) return;
    const { doc, updateDoc } = window.firebaseFns;
    try {
        await updateDoc(doc(window.db, 'accounts', docId), { status: a.status === 'Active' ? 'Inactive' : 'Active' });
        await loadAccounts(); renderAccounts(); buildContacts(); renderMessages();
    } catch (e) { console.error('Error updating status:', e); alert('Failed to update status.'); }
}