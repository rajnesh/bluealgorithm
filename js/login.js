document.addEventListener('DOMContentLoaded', () => {
    const form = document.getElementById('loginForm');
    const messageEl = document.getElementById('loginMessage');
    const usernameInput = document.getElementById('username');
    const passwordInput = document.getElementById('password');
    const reason = new URLSearchParams(window.location.search).get('reason');

    BridgeAuth.clearSession();

    if (reason === 'missing') {
        setMessage('Please sign in to continue.', 'info');
    } else if (reason === 'unauthorized') {
        setMessage('You need admin permissions to view that page.', 'warning');
    }

    const existing = BridgeAuth.loadSession();
    if (existing && !BridgeAuth.isSessionExpired(existing)) {
        BridgeAuth.redirectByRole(existing);
        return;
    }

    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const username = usernameInput.value.trim();
        const password = passwordInput.value.trim();
        if (!username || !password) {
            setMessage('Enter both username and password.', 'error');
            return;
        }
        setMessage('Signing in...', 'info');
        try {
            const response = await fetch('/api/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ username, password })
            });
            if (!response.ok) {
                const msg = await response.json().catch(() => ({ message: 'Unable to sign in' }));
                setMessage(msg.message || 'Invalid credentials', 'error');
                return;
            }
            const payload = await response.json();
            const session = {
                token: payload.token,
                username: payload.user.username,
                nickname: payload.user.nickname,
                role: payload.user.role,
                expiresAt: Date.now() + 30 * 60 * 1000,
                lastActive: Date.now()
            };
            BridgeAuth.saveSession(session);
            BridgeAuth.redirectByRole(session);
        } catch (err) {
            setMessage('Network error. Please try again.', 'error');
        }
    });

    function setMessage(text, type) {
        if (!messageEl) return;
        messageEl.textContent = text;
        messageEl.className = `message ${type || ''}`;
    }
});
