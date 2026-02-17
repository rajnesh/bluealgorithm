(function () {
    document.addEventListener('DOMContentLoaded', () => {
        // New player UI is handled directly in app.js; keep legacy script dormant when that UI exists.
        if (document.querySelector('.player-tab-bar')) {
            return;
        }

        window.DAILY_MODE = true;
        const session = BridgeAuth.startSessionWatcher({ roles: ['player', 'admin'] });
        if (!session) return;

        const panel = document.getElementById('dailyTournamentPanel');
        const statusEl = document.getElementById('dailyStatus');
        const weekContainer = document.getElementById('weekHands');
        const playBtn = document.getElementById('playTodayBtn');
        const refreshBtn = document.getElementById('refreshWeekBtn');
        const submitBtn = document.getElementById('submitTodayBtn');

        if (panel) panel.style.display = 'block';

        refreshWeek();

        playBtn?.addEventListener('click', () => {
            loadToday();
        });
        refreshBtn?.addEventListener('click', () => {
            refreshWeek();
        });
        submitBtn?.addEventListener('click', () => {
            submitToday();
        });

        async function loadToday() {
            setStatus('Loading today\'s hand...', 'info');
            try {
                const res = await fetch('/api/hands/today', { headers: { ...BridgeAuth.getAuthHeaders() } });
                const body = await res.json().catch(() => ({}));
                if (!res.ok) {
                    setStatus(body.message || 'No hand for today yet.', 'error');
                    return;
                }
                if (body.play && body.play.submittedAt) {
                    setStatus('You already submitted today. Viewing hand in read-only mode.', 'warning');
                } else {
                    setStatus('Hand loaded. Bid and play once.', 'info');
                }
                if (window.applyExternalDeal) {
                    window.applyExternalDeal(body);
                }
                if (body.play && body.play.submittedAt) {
                    disablePlayButtons();
                }
            } catch (err) {
                setStatus('Network error loading today\'s hand.', 'error');
            }
        }

        async function refreshWeek() {
            if (!weekContainer) return;
            weekContainer.textContent = 'Loading week...';
            try {
                const res = await fetch('/api/hands/week', { headers: { ...BridgeAuth.getAuthHeaders() } });
                const data = await res.json().catch(() => ({}));
                if (!res.ok) {
                    weekContainer.textContent = data.message || 'Unable to load week.';
                    return;
                }
                renderWeek(data.week || []);
            } catch (err) {
                weekContainer.textContent = 'Network error while loading week.';
            }
        }

        function renderWeek(days) {
            weekContainer.innerHTML = '';
            if (!days.length) {
                weekContainer.textContent = 'No hands scheduled for this week yet.';
                return;
            }
            const todayISO = new Date().toISOString().slice(0, 10);
            days.forEach((day) => {
                const card = document.createElement('div');
                card.className = 'user-card';
                const row = document.createElement('div');
                row.className = 'user-card-row';
                const name = document.createElement('div');
                name.className = 'user-name';
                name.textContent = day.date;
                const badge = document.createElement('span');
                badge.className = 'badge role-' + (day.hasHand ? 'admin' : 'player');
                badge.textContent = day.hasHand ? 'Ready' : 'Unset';
                row.appendChild(name);
                row.appendChild(badge);
                const meta = document.createElement('div');
                meta.className = 'muted';
                meta.textContent = `Dealer ${day.dealer || '-'} • Vul ${day.vulnerability || 'none'}`;
                card.appendChild(row);
                card.appendChild(meta);
                if (day.playSubmitted) {
                    const submitted = document.createElement('div');
                    submitted.className = 'message info';
                    submitted.textContent = 'Submitted';
                    card.appendChild(submitted);
                    if (day.date === todayISO) {
                        disablePlayButtons();
                    }
                } else if (day.date === todayISO && day.hasHand) {
                    const cta = document.createElement('div');
                    cta.className = 'message warning';
                    cta.textContent = 'Playable today';
                    card.appendChild(cta);
                } else if (day.date < todayISO && day.hands) {
                    const seats = document.createElement('div');
                    seats.className = 'muted';
                    seats.innerHTML = `N: ${day.hands.N || '-'}<br>E: ${day.hands.E || '-'}<br>S: ${day.hands.S || '-'}<br>W: ${day.hands.W || '-'}`;
                    card.appendChild(seats);
                }
                weekContainer.appendChild(card);
            });
        }

        async function submitToday() {
            setStatus('Submitting today\'s auction...', 'info');
            const todayISO = new Date().toISOString().slice(0, 10);
            const auction = (window.getAuctionHistoryForTests && window.getAuctionHistoryForTests()) || [];
            if (!auction.length) {
                setStatus('No auction to submit yet.', 'error');
                return;
            }
            try {
                const res = await fetch('/api/hands/play', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', ...BridgeAuth.getAuthHeaders() },
                    body: JSON.stringify({ date: todayISO, auction })
                });
                const body = await res.json().catch(() => ({}));
                if (!res.ok) {
                    setStatus(body.message || 'Unable to submit.', 'error');
                    return;
                }
                setStatus('Submitted. Thank you!', 'info');
                disablePlayButtons();
                refreshWeek();
            } catch (err) {
                setStatus('Network error while submitting.', 'error');
            }
        }

        function disablePlayButtons() {
            playBtn?.setAttribute('disabled', 'disabled');
            submitBtn?.setAttribute('disabled', 'disabled');
        }

        function setStatus(text, type) {
            if (!statusEl) return;
            statusEl.textContent = text;
            statusEl.className = `message ${type || ''}`;
        }
    });
})();
