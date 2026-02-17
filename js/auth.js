(function () {
    const SESSION_KEY = 'bridge_session';
    const MAX_IDLE_MS = 30 * 60 * 1000; // 30 minutes

    function loadSession() {
        try {
            const raw = localStorage.getItem(SESSION_KEY);
            return raw ? JSON.parse(raw) : null;
        } catch (err) {
            return null;
        }
    }

    function saveSession(session) {
        if (!session) return;
        const now = Date.now();
        const payload = {
            ...session,
            lastActive: now,
            expiresAt: now + MAX_IDLE_MS
        };
        localStorage.setItem(SESSION_KEY, JSON.stringify(payload));
    }

    function clearSession() {
        try {
            localStorage.removeItem(SESSION_KEY);
        } catch (err) {
            /* ignore */
        }
    }

    function isSessionExpired(session) {
        if (!session) return true;
        const now = Date.now();
        if (session.expiresAt && now > session.expiresAt) return true;
        const lastActive = session.lastActive || session.loginAt || 0;
        return now - lastActive > MAX_IDLE_MS;
    }

    function logoutAndRedirect(reason) {
        clearSession();
        const suffix = reason ? `?reason=${encodeURIComponent(reason)}` : '';
        window.location.href = `/login.html${suffix}`;
    }

    function redirectByRole(session) {
        if (!session) {
            logoutAndRedirect('missing');
            return;
        }
        if (session.role === 'admin') {
            window.location.href = '/admin.html';
        } else {
            window.location.href = '/index.html?mode=daily';
        }
    }

    function startSessionWatcher(options = {}) {
        const allowedRoles = options.roles || null;
        let session = loadSession();
        if (!session || isSessionExpired(session)) {
            logoutAndRedirect('timeout');
            return null;
        }
        if (allowedRoles && !allowedRoles.includes(session.role)) {
            redirectByRole(session);
            return null;
        }

        const updateActivity = () => {
            const current = loadSession();
            if (!current) {
                logoutAndRedirect('timeout');
                return;
            }
            const now = Date.now();
            current.lastActive = now;
            current.expiresAt = now + MAX_IDLE_MS;
            saveSession(current);
        };

        ['click', 'keydown', 'mousemove', 'touchstart'].forEach((evt) => {
            window.addEventListener(evt, updateActivity, { passive: true });
        });

        const intervalId = window.setInterval(() => {
            const current = loadSession();
            if (!current || isSessionExpired(current)) {
                clearInterval(intervalId);
                logoutAndRedirect('timeout');
                return;
            }
            if (allowedRoles && !allowedRoles.includes(current.role)) {
                clearInterval(intervalId);
                redirectByRole(current);
            }
        }, 30000);

        return session;
    }

    function getAuthHeaders() {
        const session = loadSession();
        return session && session.token ? { Authorization: `Bearer ${session.token}` } : {};
    }

    window.BridgeAuth = {
        loadSession,
        saveSession,
        clearSession,
        isSessionExpired,
        startSessionWatcher,
        logoutAndRedirect,
        redirectByRole,
        getAuthHeaders
    };
})();
