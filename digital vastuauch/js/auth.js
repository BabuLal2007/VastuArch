/**
 * ============================================================================
 * auth.js - Production Firebase Authentication, Firestore Cloud Sync & Routing
 * ============================================================================
 */

(function () {
    'use strict';

    let fbApp = null;
    let fbAuth = null;
    let fbDb = null;
    let isConfigured = false;
    let currentUser = null;
    let pendingOobCode = null;
    let authInitialized = false;
    let activeAuthRequest = false;
    let pendingResendEmail = '';

    const AUTH_VIEW_IDS = [
        'auth-view-signin',
        'auth-view-signup',
        'auth-view-forgot',
        'auth-view-reset',
        'auth-view-verify',
        'auth-view-success'
    ];

    function getFirebaseEnv() {
        return window.__VASTU_FIREBASE_ENV__ || { configured: false, config: {} };
    }

    function escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function mapFirebaseError(err) {
        const code = (err && err.code) || '';
        const map = {
            'auth/invalid-email': 'Please enter a valid email address.',
            'auth/user-disabled': 'This account has been disabled. Contact support.',
            'auth/user-not-found': 'No account found with this email address.',
            'auth/wrong-password': 'Incorrect password. Please try again.',
            'auth/invalid-credential': 'Invalid email or password. Please check your credentials.',
            'auth/email-already-in-use': 'An account with this email already exists. Try signing in instead.',
            'auth/weak-password': 'Password is too weak. Use at least 8 characters with letters and numbers.',
            'auth/popup-closed-by-user': 'Google sign-in was cancelled before completion.',
            'auth/cancelled-popup-request': 'Sign-in request was cancelled. Please try again.',
            'auth/popup-blocked': 'Pop-up was blocked by your browser. Please allow pop-ups for this site.',
            'auth/account-exists-with-different-credential': 'An account already exists with the same email using a different sign-in method.',
            'auth/too-many-requests': 'Too many attempts. Please wait a few minutes before trying again.',
            'auth/network-request-failed': 'Network error. Please check your internet connection.',
            'auth/expired-action-code': 'This link has expired. Please request a new one.',
            'auth/invalid-action-code': 'This link is invalid or has already been used.',
            'auth/requires-recent-login': 'For security, please sign out and sign back in before changing your password.'
        };
        return map[code] || (err && err.message) || 'Authentication failed. Please try again.';
    }

    function setAuthFeedback(viewId, message, type = 'error') {
        const el = document.getElementById(`${viewId}-feedback`);
        if (!el) return;
        if (!message) {
            el.classList.add('hidden');
            el.textContent = '';
            return;
        }
        const cls = type === 'success'
            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
            : (type === 'info'
                ? 'bg-sky-50 border-sky-200 text-sky-800'
                : 'bg-red-50 border-red-200 text-red-700');
        el.className = `p-3 rounded-xl border text-xs font-semibold flex items-start gap-2 ${cls}`;
        el.innerHTML = `<i class="fa-solid ${type === 'success' ? 'fa-circle-check' : (type === 'info' ? 'fa-circle-info' : 'fa-circle-exclamation')} mt-0.5 shrink-0"></i><span>${escapeHtml(message)}</span>`;
        el.classList.remove('hidden');
    }

    function setButtonBusy(btnId, busy, busyText) {
        const btn = document.getElementById(btnId);
        if (!btn) return;
        if (busy) {
            if (!btn.dataset.origHtml) btn.dataset.origHtml = btn.innerHTML;
            btn.disabled = true;
            btn.classList.add('opacity-70', 'cursor-not-allowed');
            btn.innerHTML = `<i class="fa-solid fa-circle-notch fa-spin mr-2"></i>${escapeHtml(busyText || 'Please wait...')}`;
        } else {
            btn.disabled = false;
            btn.classList.remove('opacity-70', 'cursor-not-allowed');
            if (btn.dataset.origHtml) btn.innerHTML = btn.dataset.origHtml;
        }
    }

    function evaluatePasswordStrength(pw) {
        const val = String(pw || '');
        let score = 0;
        if (val.length >= 8) score++;
        if (/[A-Z]/.test(val) && /[a-z]/.test(val)) score++;
        if (/\d/.test(val)) score++;
        if (/[^A-Za-z0-9]/.test(val)) score++;
        const labels = ['Too Weak', 'Weak', 'Fair', 'Good', 'Strong'];
        const colors = ['bg-red-500', 'bg-red-500', 'bg-amber-500', 'bg-cyan-500', 'bg-emerald-500'];
        const widths = ['10%', '25%', '50%', '75%', '100%'];
        return { score, label: labels[score], color: colors[score], width: widths[score] };
    }

    function updatePasswordStrengthUI(inputId, barId, labelId) {
        const inp = document.getElementById(inputId);
        const bar = document.getElementById(barId);
        const lbl = document.getElementById(labelId);
        if (!inp || !bar || !lbl) return;
        const res = evaluatePasswordStrength(inp.value);
        bar.className = `h-full rounded-full transition-all duration-300 ${res.color}`;
        bar.style.width = inp.value ? res.width : '0%';
        lbl.textContent = inp.value ? res.label : 'Enter a strong password (8+ chars)';
    }

    function togglePasswordVisibility(inputId, btnEl) {
        const inp = document.getElementById(inputId);
        if (!inp) return;
        const show = inp.type === 'password';
        inp.type = show ? 'text' : 'password';
        if (btnEl) {
            const icon = btnEl.querySelector('i');
            if (icon) icon.className = show ? 'fa-regular fa-eye-slash' : 'fa-regular fa-eye';
        }
    }

    function showAuthView(viewId) {
        const shell = document.getElementById('auth-shell');
        const home = document.getElementById('home-dashboard');
        const sidebar = document.getElementById('workspace-sidebar');
        const main = document.getElementById('workspace-main');

        if (home) home.classList.add('hidden');
        if (sidebar) sidebar.classList.add('hidden');
        if (main) main.classList.add('hidden');
        if (shell) shell.classList.remove('hidden');

        AUTH_VIEW_IDS.forEach(id => {
            const v = document.getElementById(id);
            if (v) v.classList.toggle('hidden', id !== viewId);
            setAuthFeedback(id, '');
        });
    }

    function showProtectedDashboard() {
        const shell = document.getElementById('auth-shell');
        const home = document.getElementById('home-dashboard');
        const sidebar = document.getElementById('workspace-sidebar');
        const main = document.getElementById('workspace-main');

        if (shell) shell.classList.add('hidden');
        if (sidebar) sidebar.classList.add('hidden');
        if (main) main.classList.add('hidden');
        if (home) home.classList.remove('hidden');
    }

    function updateUserHeaderUI(user) {
        const nameEl = document.getElementById('header-user-name');
        const emailEl = document.getElementById('header-user-email');
        const avatarEl = document.getElementById('header-user-avatar');
        const dropName = document.getElementById('dropdown-user-name');
        const dropEmail = document.getElementById('dropdown-user-email');

        const displayName = (user && user.displayName) || (user && user.email ? user.email.split('@')[0] : 'Architect');
        const email = (user && user.email) || '';
        const initials = displayName.trim().slice(0, 2).toUpperCase() || 'VA';

        if (nameEl) nameEl.textContent = displayName;
        if (emailEl) emailEl.textContent = email;
        if (dropName) dropName.textContent = displayName;
        if (dropEmail) dropEmail.textContent = email;

        if (avatarEl) {
            if (user && user.photoURL) {
                avatarEl.innerHTML = `<img src="${escapeHtml(user.photoURL)}" alt="${escapeHtml(displayName)}" class="w-full h-full object-cover rounded-full">`;
            } else {
                avatarEl.innerHTML = `<span class="text-xs font-extrabold text-white">${escapeHtml(initials)}</span>`;
            }
        }

        // Sync Profile Modal fields if present
        const pName = document.getElementById('profile-full-name-display');
        const pEmail = document.getElementById('profile-email-display');
        const pDate = document.getElementById('profile-created-display');
        const pAvatar = document.getElementById('profile-avatar-large');
        const pInputName = document.getElementById('profile-edit-name');
        const pVerifyBadge = document.getElementById('settings-verify-badge');

        if (pName) pName.textContent = displayName;
        if (pEmail) pEmail.textContent = email;
        if (pInputName) pInputName.value = displayName;
        if (pDate && user && user.metadata && user.metadata.creationTime) {
            pDate.textContent = new Date(user.metadata.creationTime).toLocaleDateString('en-IN', {
                day: '2-digit', month: 'short', year: 'numeric'
            });
        }
        if (pAvatar) {
            if (user && user.photoURL) {
                pAvatar.innerHTML = `<img src="${escapeHtml(user.photoURL)}" alt="${escapeHtml(displayName)}" class="w-full h-full object-cover rounded-2xl">`;
            } else {
                pAvatar.innerHTML = `<span class="text-2xl font-extrabold text-white">${escapeHtml(initials)}</span>`;
            }
        }
        if (pVerifyBadge && user) {
            const verified = user.emailVerified || (user.providerData && user.providerData.some(p => p.providerId === 'google.com'));
            pVerifyBadge.className = verified
                ? 'px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800'
                : 'px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800';
            pVerifyBadge.textContent = verified ? 'Verified' : 'Pending Verification';
        }
    }

    async function ensureUserProfileDoc(user) {
        if (!fbDb || !user) return;
        try {
            const ref = fbDb.collection('users').doc(user.uid);
            const snap = await ref.get();
            const payload = {
                uid: user.uid,
                displayName: user.displayName || (user.email ? user.email.split('@')[0] : 'Architect'),
                email: user.email || '',
                photoURL: user.photoURL || '',
                emailVerified: !!user.emailVerified,
                lastLoginAt: firebase.firestore.FieldValue.serverTimestamp()
            };
            if (!snap.exists) {
                payload.createdAt = firebase.firestore.FieldValue.serverTimestamp();
            }
            await ref.set(payload, { merge: true });
        } catch (err) {
            console.warn('Firestore profile sync skipped:', err.message);
        }
    }

    async function syncCloudProjectsToLocal(user) {
        if (!fbDb || !user || typeof getSavedProjects !== 'function' || typeof setSavedProjects !== 'function') return;
        try {
            const snap = await fbDb.collection('users').doc(user.uid).collection('projects').get();
            if (snap.empty) return;
            const localList = getSavedProjects();
            const byId = new Map(localList.map(p => [p.id, p]));
            let merged = false;

            snap.forEach(doc => {
                const cloudProj = doc.data();
                if (!cloudProj || !cloudProj.id) return;
                const existing = byId.get(cloudProj.id);
                if (!existing || new Date(cloudProj.updatedAt || 0) > new Date(existing.updatedAt || 0)) {
                    byId.set(cloudProj.id, {
                        id: cloudProj.id,
                        name: cloudProj.name || 'Untitled Project',
                        createdAt: cloudProj.createdAt || new Date().toISOString(),
                        updatedAt: cloudProj.updatedAt || new Date().toISOString(),
                        uid: user.uid,
                        data: cloudProj.data || {}
                    });
                    merged = true;
                }
            });

            if (merged) {
                setSavedProjects(Array.from(byId.values()));
                if (typeof renderHomeProjects === 'function') renderHomeProjects();
            }
        } catch (err) {
            console.warn('Cloud project sync error:', err.message);
        }
    }

    async function saveProjectToCloud(proj) {
        if (!fbDb || !currentUser || !proj || !proj.id) return;
        try {
            await fbDb.collection('users').doc(currentUser.uid).collection('projects').doc(proj.id).set({
                id: proj.id,
                uid: currentUser.uid,
                name: proj.name || 'Untitled Project',
                createdAt: proj.createdAt || new Date().toISOString(),
                updatedAt: proj.updatedAt || new Date().toISOString(),
                data: proj.data || {}
            }, { merge: true });
        } catch (err) {
            console.warn('Could not save project to Firestore:', err.message);
        }
    }

    async function deleteProjectFromCloud(projectId) {
        if (!fbDb || !currentUser || !projectId) return;
        try {
            await fbDb.collection('users').doc(currentUser.uid).collection('projects').doc(projectId).delete();
        } catch (err) {
            console.warn('Could not delete project from Firestore:', err.message);
        }
    }

    async function migrateGuestProjectsToAccount() {
        if (!fbDb || !currentUser || typeof getSavedProjects !== 'function') {
            if (typeof showToast === 'function') showToast('Sign in with Firebase configured to link local projects.', 'warning');
            return;
        }
        const localProjects = getSavedProjects();
        if (localProjects.length === 0) {
            if (typeof showToast === 'function') showToast('No local guest projects found to link.', 'info');
            return;
        }
        let count = 0;
        for (const p of localProjects) {
            p.uid = currentUser.uid;
            await saveProjectToCloud(p);
            count++;
        }
        if (typeof setSavedProjects === 'function') setSavedProjects(localProjects);
        if (typeof showToast === 'function') showToast(`Linked ${count} local project(s) to your account without overwriting local data.`, 'success');
    }

    function requireConfiguredFirebase(viewId) {
        if (isConfigured && fbAuth) return true;
        setAuthFeedback(
            viewId,
            'Firebase Authentication is not configured yet. Copy .env.example to .env, add your Firebase Web App credentials (FIREBASE_API_KEY, FIREBASE_AUTH_DOMAIN, FIREBASE_PROJECT_ID, FIREBASE_APP_ID), and restart server.js.',
            'error'
        );
        return false;
    }

    async function handleSignInSubmit(e) {
        if (e) e.preventDefault();
        if (activeAuthRequest || !requireConfiguredFirebase('auth-view-signin')) return;

        const email = (document.getElementById('signin-email')?.value || '').trim();
        const password = document.getElementById('signin-password')?.value || '';
        const remember = !!(document.getElementById('signin-remember')?.checked);

        if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            setAuthFeedback('auth-view-signin', 'Please enter a valid email address.');
            return;
        }
        if (!password) {
            setAuthFeedback('auth-view-signin', 'Please enter your password.');
            return;
        }

        activeAuthRequest = true;
        setAuthFeedback('auth-view-signin', '');
        setButtonBusy('btn-signin-submit', true, 'Signing In...');

        try {
            const persistence = remember ? firebase.auth.Auth.Persistence.LOCAL : firebase.auth.Auth.Persistence.SESSION;
            await fbAuth.setPersistence(persistence);
            const cred = await fbAuth.signInWithEmailAndPassword(email, password);
            if (cred && cred.user && !cred.user.emailVerified) {
                const emailLabel = document.getElementById('verify-email-address');
                if (emailLabel) emailLabel.textContent = cred.user.email || email;
                showAuthView('auth-view-verify');
                setAuthFeedback('auth-view-verify', 'Please verify your email address before continuing to the dashboard.', 'info');
            } else {
                showAuthView('auth-view-success');
            }
        } catch (err) {
            setAuthFeedback('auth-view-signin', mapFirebaseError(err));
        } finally {
            activeAuthRequest = false;
            setButtonBusy('btn-signin-submit', false);
        }
    }

    async function handleSignUpSubmit(e) {
        if (e) e.preventDefault();
        if (activeAuthRequest || !requireConfiguredFirebase('auth-view-signup')) return;

        const fullName = (document.getElementById('signup-name')?.value || '').trim();
        const email = (document.getElementById('signup-email')?.value || '').trim();
        const password = document.getElementById('signup-password')?.value || '';
        const confirmPw = document.getElementById('signup-confirm-password')?.value || '';
        const terms = !!(document.getElementById('signup-terms')?.checked);

        if (fullName.length < 2) {
            setAuthFeedback('auth-view-signup', 'Please enter your full name (at least 2 characters).');
            return;
        }
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            setAuthFeedback('auth-view-signup', 'Please enter a valid email address.');
            return;
        }
        const strength = evaluatePasswordStrength(password);
        if (password.length < 8 || strength.score < 2) {
            setAuthFeedback('auth-view-signup', 'Password must be at least 8 characters and include a mix of letters and numbers.');
            return;
        }
        if (password !== confirmPw) {
            setAuthFeedback('auth-view-signup', 'Passwords do not match.');
            return;
        }
        if (!terms) {
            setAuthFeedback('auth-view-signup', 'Please accept the Terms & Conditions to create an account.');
            return;
        }

        activeAuthRequest = true;
        setAuthFeedback('auth-view-signup', '');
        setButtonBusy('btn-signup-submit', true, 'Creating Account...');

        try {
            const cred = await fbAuth.createUserWithEmailAndPassword(email, password);
            if (cred && cred.user) {
                await cred.user.updateProfile({ displayName: fullName });
                await ensureUserProfileDoc(cred.user);
                await cred.user.sendEmailVerification();
                const emailLabel = document.getElementById('verify-email-address');
                if (emailLabel) emailLabel.textContent = email;
                showAuthView('auth-view-verify');
                setAuthFeedback('auth-view-verify', 'Account created! A verification email has been sent to your inbox.', 'success');
            }
        } catch (err) {
            setAuthFeedback('auth-view-signup', mapFirebaseError(err));
        } finally {
            activeAuthRequest = false;
            setButtonBusy('btn-signup-submit', false);
        }
    }

    async function handleGoogleAuth(sourceViewId = 'auth-view-signin') {
        if (activeAuthRequest || !requireConfiguredFirebase(sourceViewId)) return;

        activeAuthRequest = true;
        setAuthFeedback(sourceViewId, '');
        const btnId = sourceViewId === 'auth-view-signup' ? 'btn-signup-google' : 'btn-signin-google';
        setButtonBusy(btnId, true, 'Connecting Google...');

        try {
            const provider = new firebase.auth.GoogleAuthProvider();
            provider.setCustomParameters({ prompt: 'select_account' });
            const cred = await fbAuth.signInWithPopup(provider);
            if (cred && cred.user) {
                await ensureUserProfileDoc(cred.user);
                await syncCloudProjectsToLocal(cred.user);
                showAuthView('auth-view-success');
            }
        } catch (err) {
            setAuthFeedback(sourceViewId, mapFirebaseError(err));
        } finally {
            activeAuthRequest = false;
            setButtonBusy(btnId, false);
        }
    }

    async function handleForgotPasswordSubmit(e) {
        if (e) e.preventDefault();
        if (activeAuthRequest || !requireConfiguredFirebase('auth-view-forgot')) return;

        const email = (document.getElementById('forgot-email')?.value || '').trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            setAuthFeedback('auth-view-forgot', 'Please enter your registered email address.');
            return;
        }

        activeAuthRequest = true;
        setAuthFeedback('auth-view-forgot', '');
        setButtonBusy('btn-forgot-submit', true, 'Sending Reset Link...');

        try {
            await fbAuth.sendPasswordResetEmail(email);
            pendingResendEmail = email;
            const sentBox = document.getElementById('forgot-sent-confirmation');
            const formBox = document.getElementById('forgot-form-container');
            const sentEmail = document.getElementById('forgot-sent-email');
            if (sentEmail) sentEmail.textContent = email;
            if (formBox) formBox.classList.add('hidden');
            if (sentBox) sentBox.classList.remove('hidden');
        } catch (err) {
            setAuthFeedback('auth-view-forgot', mapFirebaseError(err));
        } finally {
            activeAuthRequest = false;
            setButtonBusy('btn-forgot-submit', false);
        }
    }

    async function resendPasswordResetEmail() {
        if (!pendingResendEmail || activeAuthRequest || !requireConfiguredFirebase('auth-view-forgot')) return;
        activeAuthRequest = true;
        setButtonBusy('btn-forgot-resend', true, 'Resending...');
        try {
            await fbAuth.sendPasswordResetEmail(pendingResendEmail);
            setAuthFeedback('auth-view-forgot', `Recovery email resent to ${pendingResendEmail}.`, 'success');
        } catch (err) {
            setAuthFeedback('auth-view-forgot', mapFirebaseError(err));
        } finally {
            activeAuthRequest = false;
            setButtonBusy('btn-forgot-resend', false);
        }
    }

    async function handleResetPasswordSubmit(e) {
        if (e) e.preventDefault();
        if (activeAuthRequest || !requireConfiguredFirebase('auth-view-reset')) return;
        if (!pendingOobCode) {
            setAuthFeedback('auth-view-reset', 'Recovery link is missing or expired. Please request a new password reset.');
            return;
        }

        const newPw = document.getElementById('reset-password')?.value || '';
        const confirmPw = document.getElementById('reset-confirm-password')?.value || '';
        const strength = evaluatePasswordStrength(newPw);

        if (newPw.length < 8 || strength.score < 2) {
            setAuthFeedback('auth-view-reset', 'Password must be at least 8 characters with letters and numbers.');
            return;
        }
        if (newPw !== confirmPw) {
            setAuthFeedback('auth-view-reset', 'Passwords do not match.');
            return;
        }

        activeAuthRequest = true;
        setButtonBusy('btn-reset-submit', true, 'Updating Password...');
        try {
            await fbAuth.confirmPasswordReset(pendingOobCode, newPw);
            pendingOobCode = null;
            if (window.history && window.history.replaceState) {
                window.history.replaceState({}, document.title, window.location.pathname);
            }
            showAuthView('auth-view-signin');
            setAuthFeedback('auth-view-signin', 'Password updated successfully! Please sign in with your new password.', 'success');
        } catch (err) {
            setAuthFeedback('auth-view-reset', mapFirebaseError(err));
        } finally {
            activeAuthRequest = false;
            setButtonBusy('btn-reset-submit', false);
        }
    }

    async function resendVerificationEmail() {
        if (!fbAuth || !fbAuth.currentUser || activeAuthRequest) return;
        activeAuthRequest = true;
        setButtonBusy('btn-verify-resend', true, 'Sending...');
        try {
            await fbAuth.currentUser.sendEmailVerification();
            setAuthFeedback('auth-view-verify', 'Verification email resent. Please check your inbox and spam folder.', 'success');
        } catch (err) {
            setAuthFeedback('auth-view-verify', mapFirebaseError(err));
        } finally {
            activeAuthRequest = false;
            setButtonBusy('btn-verify-resend', false);
        }
    }

    async function refreshVerificationStatus() {
        if (!fbAuth || !fbAuth.currentUser || activeAuthRequest) return;
        activeAuthRequest = true;
        setButtonBusy('btn-verify-refresh', true, 'Checking...');
        try {
            await fbAuth.currentUser.reload();
            const user = fbAuth.currentUser;
            if (user.emailVerified) {
                await ensureUserProfileDoc(user);
                showAuthView('auth-view-success');
            } else {
                setAuthFeedback('auth-view-verify', 'Email is not verified yet. Click the link in your email, then press Refresh again.', 'info');
            }
        } catch (err) {
            setAuthFeedback('auth-view-verify', mapFirebaseError(err));
        } finally {
            activeAuthRequest = false;
            setButtonBusy('btn-verify-refresh', false);
        }
    }

    function continueToDashboard() {
        if (!fbAuth || !fbAuth.currentUser) {
            showAuthView('auth-view-signin');
            return;
        }
        const user = fbAuth.currentUser;
        const isGoogle = user.providerData && user.providerData.some(p => p.providerId === 'google.com');
        if (!user.emailVerified && !isGoogle) {
            setAuthFeedback('auth-view-verify', 'Please verify your email address first before accessing the dashboard.');
            return;
        }
        updateUserHeaderUI(user);
        showProtectedDashboard();
        if (typeof renderHomeProjects === 'function') renderHomeProjects();
    }

    async function handleProfileUpdate(e) {
        if (e) e.preventDefault();
        if (!fbAuth || !fbAuth.currentUser || activeAuthRequest) return;
        const nextName = (document.getElementById('profile-edit-name')?.value || '').trim();
        if (nextName.length < 2) {
            if (typeof showToast === 'function') showToast('Name must be at least 2 characters.', 'error');
            return;
        }
        activeAuthRequest = true;
        setButtonBusy('btn-profile-save', true, 'Saving...');
        try {
            await fbAuth.currentUser.updateProfile({ displayName: nextName });
            await ensureUserProfileDoc(fbAuth.currentUser);
            updateUserHeaderUI(fbAuth.currentUser);
            if (typeof showToast === 'function') showToast('Profile updated!', 'success');
        } catch (err) {
            if (typeof showToast === 'function') showToast(mapFirebaseError(err), 'error');
        } finally {
            activeAuthRequest = false;
            setButtonBusy('btn-profile-save', false);
        }
    }

    async function handleChangePasswordSubmit(e) {
        if (e) e.preventDefault();
        if (!fbAuth || !fbAuth.currentUser || activeAuthRequest) return;
        const user = fbAuth.currentUser;
        const curPw = document.getElementById('profile-current-password')?.value || '';
        const newPw = document.getElementById('profile-new-password')?.value || '';
        const confPw = document.getElementById('profile-confirm-password')?.value || '';

        if (!curPw) {
            if (typeof showToast === 'function') showToast('Enter your current password.', 'error');
            return;
        }
        if (newPw.length < 8 || evaluatePasswordStrength(newPw).score < 2) {
            if (typeof showToast === 'function') showToast('New password must be at least 8 characters with letters and numbers.', 'error');
            return;
        }
        if (newPw !== confPw) {
            if (typeof showToast === 'function') showToast('New passwords do not match.', 'error');
            return;
        }

        activeAuthRequest = true;
        setButtonBusy('btn-profile-change-pw', true, 'Updating...');
        try {
            const cred = firebase.auth.EmailAuthProvider.credential(user.email, curPw);
            await user.reauthenticateWithCredential(cred);
            await user.updatePassword(newPw);
            document.getElementById('profile-current-password').value = '';
            document.getElementById('profile-new-password').value = '';
            document.getElementById('profile-confirm-password').value = '';
            if (typeof showToast === 'function') showToast('Password changed successfully!', 'success');
        } catch (err) {
            if (typeof showToast === 'function') showToast(mapFirebaseError(err), 'error');
        } finally {
            activeAuthRequest = false;
            setButtonBusy('btn-profile-change-pw', false);
        }
    }

    async function signOutUser() {
        if (!confirm('Are you sure you want to sign out of Vastu Arc?')) return;
        closeAccountModal();
        const drop = document.getElementById('user-profile-dropdown');
        if (drop) drop.classList.add('hidden');

        try {
            if (fbAuth) await fbAuth.signOut();
            currentUser = null;
            if (typeof state !== 'undefined') {
                state.currentProjectId = null;
                state.currentProjectName = null;
            }
            if (typeof ACTIVE_PROJECT_ID_KEY !== 'undefined') {
                localStorage.removeItem(ACTIVE_PROJECT_ID_KEY);
            }
            try {
                localStorage.removeItem('vastu_guest_mode');
                localStorage.removeItem('vastu_workspace_open');
            } catch (e) {}
            showAuthView('auth-view-signin');
            setAuthFeedback('auth-view-signin', 'You have been signed out safely.', 'info');
        } catch (err) {
            if (typeof showToast === 'function') showToast(mapFirebaseError(err), 'error');
        }
    }

    function openAccountModal(tab = 'profile') {
        const modal = document.getElementById('account-modal');
        const drop = document.getElementById('user-profile-dropdown');
        if (drop) drop.classList.add('hidden');
        if (!modal) return;
        modal.classList.remove('hidden');
        switchAccountTab(tab);
        if (currentUser) updateUserHeaderUI(currentUser);
    }

    function closeAccountModal() {
        const modal = document.getElementById('account-modal');
        if (modal) modal.classList.add('hidden');
    }

    function switchAccountTab(tab) {
        const profPane = document.getElementById('account-tab-profile');
        const setPane = document.getElementById('account-tab-settings');
        const profBtn = document.getElementById('btn-tab-profile');
        const setBtn = document.getElementById('btn-tab-settings');
        if (profPane) profPane.classList.toggle('hidden', tab !== 'profile');
        if (setPane) setPane.classList.toggle('hidden', tab !== 'settings');
        if (profBtn) profBtn.className = tab === 'profile'
            ? 'px-4 py-2 rounded-lg text-xs font-bold bg-blue-600 text-white cursor-pointer'
            : 'px-4 py-2 rounded-lg text-xs font-bold bg-gray-100 text-gray-700 hover:bg-gray-200 cursor-pointer';
        if (setBtn) setBtn.className = tab === 'settings'
            ? 'px-4 py-2 rounded-lg text-xs font-bold bg-blue-600 text-white cursor-pointer'
            : 'px-4 py-2 rounded-lg text-xs font-bold bg-gray-100 text-gray-700 hover:bg-gray-200 cursor-pointer';
    }

    function toggleUserProfileDropdown() {
        const drop = document.getElementById('user-profile-dropdown');
        if (drop) drop.classList.toggle('hidden');
    }

    function restoreLastSessionOrDashboard() {
        let shouldReopen = false;
        let activeId = null;
        try {
            shouldReopen = localStorage.getItem('vastu_workspace_open') === '1';
            if (typeof ACTIVE_PROJECT_ID_KEY !== 'undefined') {
                activeId = localStorage.getItem(ACTIVE_PROJECT_ID_KEY);
            }
        } catch (e) {}

        if (shouldReopen && activeId && typeof getSavedProjects === 'function' && typeof openSavedProject === 'function') {
            const exists = getSavedProjects().some(p => p.id === activeId);
            if (exists) {
                const shell = document.getElementById('auth-shell');
                if (shell) shell.classList.add('hidden');
                openSavedProject(activeId);
                return;
            }
        }
        showProtectedDashboard();
        if (typeof renderHomeProjects === 'function') renderHomeProjects();
    }

    function continueAsLocalGuest(silent = false) {
        if (isConfigured) return; // Never bypass Firebase once configured
        try { localStorage.setItem('vastu_guest_mode', '1'); } catch (e) {}
        updateUserHeaderUI({ displayName: 'Local Guest', email: 'Offline Local Storage Mode' });
        restoreLastSessionOrDashboard();
        if (!silent && typeof showToast === 'function') {
            showToast('Opened in Local Guest Mode. Projects are saved in browser storage.', 'info');
        }
    }

    async function handleActionUrlParams() {
        const params = new URLSearchParams(window.location.search);
        const mode = params.get('mode');
        const oobCode = params.get('oobCode');
        if (!mode || !oobCode || !fbAuth) return false;

        if (mode === 'resetPassword') {
            pendingOobCode = oobCode;
            showAuthView('auth-view-reset');
            try {
                const email = await fbAuth.verifyPasswordResetCode(oobCode);
                const info = document.getElementById('reset-email-badge');
                if (info) info.textContent = email;
            } catch (err) {
                pendingOobCode = null;
                setAuthFeedback('auth-view-reset', mapFirebaseError(err));
            }
            return true;
        }

        if (mode === 'verifyEmail') {
            showAuthView('auth-view-verify');
            try {
                await fbAuth.applyActionCode(oobCode);
                if (fbAuth.currentUser) await fbAuth.currentUser.reload();
                if (window.history && window.history.replaceState) {
                    window.history.replaceState({}, document.title, window.location.pathname);
                }
                showAuthView('auth-view-success');
            } catch (err) {
                setAuthFeedback('auth-view-verify', mapFirebaseError(err));
            }
            return true;
        }
        return false;
    }

    async function initAuthSystem() {
        if (authInitialized) return;
        authInitialized = true;

        const env = getFirebaseEnv();
        const cfgBanner = document.getElementById('auth-config-banner');

        if (!env.configured || typeof firebase === 'undefined') {
            isConfigured = false;
            if (cfgBanner) cfgBanner.classList.remove('hidden');
            let wasGuest = false;
            try { wasGuest = localStorage.getItem('vastu_guest_mode') === '1'; } catch (e) {}
            if (wasGuest) {
                continueAsLocalGuest(true);
            } else {
                showAuthView('auth-view-signin');
            }
            return;
        }

        try {
            fbApp = firebase.apps && firebase.apps.length ? firebase.app() : firebase.initializeApp(env.config);
            fbAuth = firebase.auth();
            fbDb = firebase.firestore();
            isConfigured = true;
            if (cfgBanner) cfgBanner.classList.add('hidden');
        } catch (err) {
            console.error('Firebase init failed:', err);
            isConfigured = false;
            if (cfgBanner) cfgBanner.classList.remove('hidden');
            showAuthView('auth-view-signin');
            return;
        }

        const handledLink = await handleActionUrlParams();
        if (handledLink) return;

        fbAuth.onAuthStateChanged(async (user) => {
            currentUser = user || null;
            if (!user) {
                showAuthView('auth-view-signin');
                return;
            }
            const isGoogle = user.providerData && user.providerData.some(p => p.providerId === 'google.com');
            if (!user.emailVerified && !isGoogle) {
                const emailLabel = document.getElementById('verify-email-address');
                if (emailLabel) emailLabel.textContent = user.email || '';
                showAuthView('auth-view-verify');
                return;
            }
            updateUserHeaderUI(user);
            await ensureUserProfileDoc(user);
            await syncCloudProjectsToLocal(user);
            showProtectedDashboard();
            if (typeof renderHomeProjects === 'function') renderHomeProjects();
        });
    }

    document.addEventListener('click', (e) => {
        const drop = document.getElementById('user-profile-dropdown');
        const trigger = document.getElementById('user-profile-trigger');
        if (drop && !drop.classList.contains('hidden')) {
            if (!drop.contains(e.target) && (!trigger || !trigger.contains(e.target))) {
                drop.classList.add('hidden');
            }
        }
    });

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initAuthSystem);
    } else {
        initAuthSystem();
    }

    window.VastuAuth = {
        isConfigured: () => isConfigured,
        getCurrentUser: () => currentUser,
        saveProjectToCloud,
        deleteProjectFromCloud,
        migrateGuestProjectsToAccount
    };
    window.showAuthView = showAuthView;
    window.handleSignInSubmit = handleSignInSubmit;
    window.handleSignUpSubmit = handleSignUpSubmit;
    window.handleGoogleAuth = handleGoogleAuth;
    window.handleForgotPasswordSubmit = handleForgotPasswordSubmit;
    window.resendPasswordResetEmail = resendPasswordResetEmail;
    window.handleResetPasswordSubmit = handleResetPasswordSubmit;
    window.resendVerificationEmail = resendVerificationEmail;
    window.refreshVerificationStatus = refreshVerificationStatus;
    window.continueToDashboard = continueToDashboard;
    window.handleProfileUpdate = handleProfileUpdate;
    window.handleChangePasswordSubmit = handleChangePasswordSubmit;
    window.signOutUser = signOutUser;
    window.openAccountModal = openAccountModal;
    window.closeAccountModal = closeAccountModal;
    window.switchAccountTab = switchAccountTab;
    window.toggleUserProfileDropdown = toggleUserProfileDropdown;
    window.togglePasswordVisibility = togglePasswordVisibility;
    window.updatePasswordStrengthUI = updatePasswordStrengthUI;
    window.migrateGuestProjectsToAccount = migrateGuestProjectsToAccount;
    window.continueAsLocalGuest = continueAsLocalGuest;
})();
