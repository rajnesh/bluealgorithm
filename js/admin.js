document.addEventListener('DOMContentLoaded', () => {
    const session = BridgeAuth.startSessionWatcher({ roles: ['admin'] });
    if (!session) return;

    const welcomeEl = document.getElementById('adminWelcome');
    const listEl = document.getElementById('userList');
    const form = document.getElementById('addUserForm');
    const statusEl = document.getElementById('adminStatus');
    const logoutBtn = document.getElementById('logoutBtn');
    const handForm = document.getElementById('dailyHandForm');
    const handStatus = document.getElementById('handStatus');
    const generateBtn = document.getElementById('generateHandBtn');
    const applyBtn = document.getElementById('applyHandBtn');
    const weekHandPreview = document.getElementById('weekHandPreview');
    const weekTable = document.getElementById('weekTable');
    const nextWeekTable = document.getElementById('nextWeekTable');
    const nextWeekHandPreview = document.getElementById('nextWeekHandPreview');
    const weekAfterTable = document.getElementById('weekAfterTable');
    const weekAfterHandPreview = document.getElementById('weekAfterHandPreview');
    const futureWeekTable = document.getElementById('futureWeekTable');
    const futureWeekHandPreview = document.getElementById('futureWeekHandPreview');
    const futureWeekSelect = document.getElementById('futureWeekSelect');
    const weekHandHeading = document.getElementById('weekHandHeading');
    const nextWeekHandHeading = document.getElementById('nextWeekHandHeading');
    const weekAfterHandHeading = document.getElementById('weekAfterHandHeading');
    const historyHandHeading = document.getElementById('historyHandHeading');
    const futureHandHeading = document.getElementById('futureHandHeading');
    const handValidation = document.getElementById('handValidation');
    const handDateInput = handForm ? handForm.handDate : null;
    const handStatsEls = {
        N: document.getElementById('handNorthStats'),
        E: document.getElementById('handEastStats'),
        S: document.getElementById('handSouthStats'),
        W: document.getElementById('handWestStats')
    };
    const handPreview = document.getElementById('handPreview');
    const resultsGrid = document.getElementById('resultsGrid');
    const resultsStatus = document.getElementById('resultsStatus');
    const resultsWeekSelect = document.getElementById('resultsWeekSelect');
    const historyWeekSelect = document.getElementById('historyWeekSelect');
    const loadHistoryWeekBtn = document.getElementById('loadHistoryWeekBtn');
    const historyWeekTable = document.getElementById('historyWeekTable');
    const historyHandPreview = document.getElementById('historyHandPreview');
    const tabButtons = document.querySelectorAll('.admin-tab');
    const tabPanels = document.querySelectorAll('.admin-panel');
    const FIRST_WEEK_START = '2026-01-04';

    if (welcomeEl && session.nickname) {
        welcomeEl.textContent = `Welcome, ${session.nickname}`;
    }

    if (logoutBtn) {
        logoutBtn.addEventListener('click', () => BridgeAuth.logoutAndRedirect('logout'));
    }

    loadUsers();
    loadWeek();
    loadNextWeek();
    loadWeekAfter();
    loadFutureWeek();
    populateWeekSelectors();

    if (handDateInput) {
        const today = toISODateLocal(new Date());
        handDateInput.min = today;
        if (!handDateInput.value || handDateInput.value < today) {
            handDateInput.value = today;
        }
    }

    form?.addEventListener('submit', async (event) => {
        event.preventDefault();
        const username = form.username.value.trim();
        const nickname = form.nickname.value.trim();
        const password = form.password.value.trim();
        const role = form.role.value;
        if (!username || !nickname || !password) {
            setStatus('Please fill all fields.', 'error');
            return;
        }
        try {
            const res = await fetch('/api/users', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...BridgeAuth.getAuthHeaders() },
                body: JSON.stringify({ username, nickname, password, role })
            });
            if (!res.ok) {
                const body = await res.json().catch(() => ({}));
                setStatus(body.message || 'Unable to add user', 'error');
                return;
            }
            form.reset();
            setStatus('User added successfully.', 'info');
            loadUsers();
        } catch (err) {
            setStatus('Network error while adding user.', 'error');
        }
    });

    generateBtn?.addEventListener('click', () => {
        if (!handForm) return;
        const deal = generateRandomDeal();
        if (!deal) return;
        handForm.handNorth.value = deal.N;
        handForm.handEast.value = deal.E;
        handForm.handSouth.value = deal.S;
        handForm.handWest.value = deal.W;
        updateAllHandStats();
        setHandStatus('Random hand generated. Review points and edit if needed, then save.', 'info');
    });

    handForm?.addEventListener('submit', async (event) => {
        event.preventDefault();
        const date = handForm.handDate.value;
        const dealer = handForm.handDealer.value;
        const hands = {
            N: handForm.handNorth.value.trim(),
            E: handForm.handEast.value.trim(),
            S: handForm.handSouth.value.trim(),
            W: handForm.handWest.value.trim()
        };
        if (!date || !dealer || !hands.N || !hands.E || !hands.S || !hands.W) {
            setHandStatus('Please provide date, dealer, and all four hands.', 'error');
            return;
        }
        const today = toISODateLocal(new Date());
        if (date < today) {
            showValidation(['Date must be today or in the future.']);
            setHandStatus('Choose today or a future date.', 'error');
            return;
        }
        const validation = validateHands(hands);
        if (!validation.valid) {
            showValidation(validation.errors);
            setHandStatus('Fix the highlighted issues before saving.', 'error');
            return;
        }
        showValidation([]);
        try {
            const res = await fetch('/api/hands', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...BridgeAuth.getAuthHeaders() },
                body: JSON.stringify({ date, dealer, hands })
            });
            const body = await res.json().catch(() => ({}));
            if (!res.ok) {
                setHandStatus(body.message || 'Unable to save hand', 'error');
                return;
            }
            setHandStatus('Hand saved for ' + date + '.', 'info');
            loadWeek();
        } catch (err) {
            setHandStatus('Network error while saving hand.', 'error');
        }
    });

    applyBtn?.addEventListener('click', () => applyHandPreviewFromForm());

    const seatIdMap = { handNorth: 'N', handEast: 'E', handSouth: 'S', handWest: 'W' };
    Object.keys(seatIdMap).forEach((id) => {
        const el = document.getElementById(id);
        if (!el) return;
        el.addEventListener('input', () => updateHandStats(seatIdMap[id], el.value));
    });

    loadHistoryWeekBtn?.addEventListener('click', () => {
        const start = historyWeekSelect?.value || null;
        loadHistoryWeek(start);
    });

    futureWeekSelect?.addEventListener('change', () => {
        loadFutureWeek(futureWeekSelect.value);
    });

    resultsWeekSelect?.addEventListener('change', () => {
        loadWeeklyResults(resultsWeekSelect.value || null);
    });

    historyWeekSelect?.addEventListener('change', () => {
        // Lazy load only when user clicks load button
    });

    tabButtons.forEach((btn) => {
        btn.addEventListener('click', () => switchTab(btn.getAttribute('data-tab')));
    });

    function switchTab(target) {
        tabButtons.forEach((btn) => {
            const isActive = btn.getAttribute('data-tab') === target;
            btn.classList.toggle('active', isActive);
            btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
        });
        tabPanels.forEach((panel) => {
            panel.classList.toggle('active', panel.getAttribute('data-panel') === target);
        });
        if (target === 'schedule') {
            loadWeek();
        } else if (target === 'nextweek') {
            loadNextWeek();
        } else if (target === 'weekafter') {
            loadWeekAfter();
        } else if (target === 'future') {
            loadFutureWeek(futureWeekSelect ? futureWeekSelect.value : null);
        } else if (target === 'results') {
            loadWeeklyResults(resultsWeekSelect ? resultsWeekSelect.value : null);
        } else if (target === 'history') {
            loadHistoryWeek(historyWeekSelect ? historyWeekSelect.value : null);
        }
    }

    async function loadUsers() {
        listEl.textContent = 'Loading users...';
        try {
            const res = await fetch('/api/users', { headers: { ...BridgeAuth.getAuthHeaders() } });
            if (res.status === 401) {
                BridgeAuth.logoutAndRedirect('timeout');
                return;
            }
            if (res.status === 403) {
                BridgeAuth.logoutAndRedirect('unauthorized');
                return;
            }
            if (!res.ok) {
                listEl.textContent = 'Failed to load users.';
                return;
            }
            const data = await res.json();
            renderUsers(data.users || []);
        } catch (err) {
            listEl.textContent = 'Network error while loading users.';
        }
    }

    function getWeekStart(offsetWeeks = 0) {
        const start = weekStartFromDate(new Date());
        start.setDate(start.getDate() + offsetWeeks * 7);
        return toISODateLocal(start);
    }

    async function loadWeek(start) {
        await loadWeekInto(weekTable, weekHandPreview, start || getWeekStart(0), 'week schedule');
    }

    async function loadNextWeek() {
        await loadWeekInto(nextWeekTable, nextWeekHandPreview, getWeekStart(1), 'next week schedule');
    }

    async function loadWeekAfter() {
        await loadWeekInto(weekAfterTable, weekAfterHandPreview, getWeekStart(2), 'following week schedule');
    }

    async function loadFutureWeek(start) {
        const defaultStart = getWeekStart(3);
        const targetStart = start || defaultStart;
        if (futureWeekSelect && !futureWeekSelect.value) {
            futureWeekSelect.min = defaultStart;
            futureWeekSelect.step = 7;
            futureWeekSelect.value = targetStart;
        }
        await loadWeekInto(futureWeekTable, futureWeekHandPreview, targetStart, 'future week schedule');
    }

    async function loadWeekInto(targetTable, previewTarget, start, label) {
        if (!targetTable) return;
        targetTable.textContent = `Loading ${label || 'week'}...`;
        try {
            const query = start ? `?start=${encodeURIComponent(start)}` : '';
            const res = await fetch(`/api/hands/week${query}`, { headers: { ...BridgeAuth.getAuthHeaders() } });
            if (!res.ok) {
                targetTable.textContent = `Unable to load ${label || 'week'}.`;
                return;
            }
            const data = await res.json();
            renderWeek(data.week || [], targetTable, { enableView: true, previewTarget });
        } catch (err) {
            targetTable.textContent = `Network error while loading ${label || 'week'}.`;
        }
    }

    async function loadHistoryWeek(start) {
        if (!historyWeekTable) return;
        historyWeekTable.textContent = 'Loading week...';
        try {
            const query = start ? `?start=${encodeURIComponent(start)}` : '';
            const res = await fetch(`/api/hands/week${query}`, { headers: { ...BridgeAuth.getAuthHeaders() } });
            if (!res.ok) {
                historyWeekTable.textContent = 'Unable to load week.';
                return;
            }
            const data = await res.json();
            renderWeek(data.week || [], historyWeekTable, { enableView: true, previewTarget: historyHandPreview });
        } catch (err) {
            historyWeekTable.textContent = 'Network error while loading history week.';
        }
    }

    function renderWeek(week, targetEl, options = {}) {
        if (!targetEl) return;
        if (!week.length) {
            targetEl.textContent = 'No hands scheduled yet.';
            return;
        }
        const table = document.createElement('div');
        table.className = 'week-grid';
        week.forEach((day) => {
            const card = document.createElement('div');
            card.className = 'user-card';
            const heading = document.createElement('div');
            heading.className = 'user-card-row';
            const title = document.createElement('div');
            title.className = 'user-name';
            title.textContent = day.date;
            const badge = document.createElement('span');
            badge.className = 'badge role-' + (day.hasHand ? 'admin' : 'player');
            badge.textContent = day.hasHand ? 'Ready' : 'Unassigned';
            heading.appendChild(title);
            heading.appendChild(badge);
            const meta = document.createElement('div');
            meta.className = 'muted';
            meta.textContent = `Dealer ${day.dealer || '-'} • Vul ${day.vulnerability}`;
            card.appendChild(heading);
            card.appendChild(meta);
            if (options.enableView && day.hasHand) {
                const viewBtn = document.createElement('button');
                viewBtn.textContent = 'View hand';
                viewBtn.className = 'main-btn compact secondary';
                viewBtn.addEventListener('click', () => loadHandForDate(day.date, options.previewTarget || weekHandPreview, { syncForm: true }));
                card.appendChild(viewBtn);
            }
            table.appendChild(card);
        });
        targetEl.innerHTML = '';
        targetEl.appendChild(table);
    }

    function generateRandomDeal() {
        const deck = createDeck();
        shuffle(deck);
        const seats = {
            N: deck.slice(0, 13),
            E: deck.slice(13, 26),
            S: deck.slice(26, 39),
            W: deck.slice(39, 52)
        };
        return Object.keys(seats).reduce((acc, seat) => {
            acc[seat] = formatHand(seats[seat]);
            return acc;
        }, {});
    }

    function createDeck() {
        const suits = ['S', 'H', 'D', 'C'];
        const ranks = ['A', 'K', 'Q', 'J', 'T', '9', '8', '7', '6', '5', '4', '3', '2'];
        const deck = [];
        suits.forEach((s) => ranks.forEach((r) => deck.push(r + s)));
        return deck;
    }

    function shuffle(arr) {
        for (let i = arr.length - 1; i > 0; i -= 1) {
            const j = Math.floor(Math.random() * (i + 1));
            [arr[i], arr[j]] = [arr[j], arr[i]];
        }
    }

    function formatHand(cards) {
        const suits = { S: [], H: [], D: [], C: [] };
        const order = ['A', 'K', 'Q', 'J', 'T', '9', '8', '7', '6', '5', '4', '3', '2'];
        cards.forEach((card) => {
            const suit = card.slice(-1);
            const rank = card.slice(0, -1);
            suits[suit].push(rank);
        });
        const toString = (arr) => order.filter((r) => arr.includes(r)).join('');
        return `${toString(suits.S)} ${toString(suits.H)} ${toString(suits.D)} ${toString(suits.C)}`.trim();
    }

    function setHandStatus(text, type) {
        if (!handStatus) return;
        handStatus.textContent = text;
        handStatus.className = `message ${type || ''}`;
    }

    function updateAllHandStats() {
        const seats = { N: 'handNorth', E: 'handEast', S: 'handSouth', W: 'handWest' };
        Object.entries(seats).forEach(([seat, id]) => {
            const el = document.getElementById(id);
            if (el) updateHandStats(seat, el.value);
        });
    }

    function updateHandStats(seat, text) {
        const statsEl = handStatsEls[seat];
        if (!statsEl) return;
        const parsed = parseHand(text || '');
        const cardCount = parsed.cards.length;
        const baseText = `HCP ${parsed.hcp} • DP ${parsed.dp}`;
        statsEl.className = 'hand-stats';
        if (parsed.errors.length) {
            statsEl.textContent = parsed.errors[0];
            statsEl.classList.add('warning');
        } else {
            statsEl.textContent = `${baseText} • ${cardCount} cards`;
        }
    }

    function parseHand(text) {
        const ranks = ['A', 'K', 'Q', 'J', 'T', '9', '8', '7', '6', '5', '4', '3', '2'];
        const rankValues = { A: 4, K: 3, Q: 2, J: 1 };
        const suits = ['S', 'H', 'D', 'C'];
        const errors = [];
        const cleaned = (text || '').replace(/\./g, ' ').trim().toUpperCase();
        if (!cleaned) {
            return { cards: [], hcp: 0, dp: 0, errors: ['Enter a hand for this seat.'], suits: { S: [], H: [], D: [], C: [] }, lengths: { S: 0, H: 0, D: 0, C: 0 } };
        }
        const tokens = cleaned.split(/\s+/).filter(Boolean);
        if (tokens.length > 4) {
            errors.push('Use up to four suit chunks (S H D C).');
        }
        while (tokens.length < 4) tokens.push('');
        const cards = [];
        const lengths = {};
        const suitMap = { S: [], H: [], D: [], C: [] };
        tokens.slice(0, 4).forEach((chunk, idx) => {
            const suit = suits[idx];
            const chars = chunk.split('');
            chars.forEach((ch) => {
                if (!ranks.includes(ch)) {
                    errors.push(`Invalid rank "${ch}" in ${suit}`);
                    return;
                }
                cards.push(ch + suit);
                suitMap[suit].push(ch);
            });
            lengths[suit] = chars.length;
        });
        const hcp = cards.reduce((sum, card) => sum + (rankValues[card[0]] || 0), 0);
        const dp = Object.values(lengths).reduce((sum, len) => sum + (len === 0 ? 3 : len === 1 ? 2 : len === 2 ? 1 : 0), 0);
        return { cards, hcp, dp, errors, suits: suitMap, lengths };
    }

    function toISODateLocal(dateObj) {
        if (!dateObj) return '';
        const yr = dateObj.getFullYear();
        const mo = `${dateObj.getMonth() + 1}`.padStart(2, '0');
        const dy = `${dateObj.getDate()}`.padStart(2, '0');
        return `${yr}-${mo}-${dy}`;
    }

    function validateHands(hands) {
        const errors = [];
        const seen = new Set();
        const seats = ['N', 'E', 'S', 'W'];
        const parsed = {};
        seats.forEach((seat) => {
            const detail = parseHand(hands[seat] || '');
            parsed[seat] = detail;
            if (detail.errors.length) {
                detail.errors.forEach((err) => errors.push(`${seatLabel(seat)}: ${err}`));
            }
            if (detail.cards.length !== 13) {
                errors.push(`${seatLabel(seat)} needs 13 cards (has ${detail.cards.length}).`);
            }
            detail.cards.forEach((card) => {
                if (seen.has(card)) {
                    errors.push(`Duplicate card ${card} found across seats.`);
                }
                seen.add(card);
            });
        });
        return { valid: errors.length === 0, errors, parsed };
    }

    function showValidation(errs) {
        if (!handValidation) return;
        if (!errs || !errs.length) {
            handValidation.textContent = '';
            handValidation.className = 'message';
            return;
        }
        handValidation.textContent = errs.join(' ');
        handValidation.className = 'message error';
    }

    function seatLabel(seat) {
        return seat === 'N' ? 'North' : seat === 'E' ? 'East' : seat === 'S' ? 'South' : 'West';
    }

    function renderUsers(users) {
        if (!users.length) {
            listEl.textContent = 'No users found.';
            return;
        }
        const container = document.createElement('div');
        container.className = 'user-list-rows';
        users.forEach((user) => {
            const row = document.createElement('div');
            row.className = 'user-row';

            const name = document.createElement('div');
            name.className = 'user-name';
            name.textContent = `${user.nickname} (${user.username})`;

            const role = document.createElement('span');
            role.className = `badge role-${user.role}`;
            role.textContent = user.role;

            const actions = document.createElement('div');
            actions.className = 'user-card-actions';
            const removeBtn = document.createElement('button');
            removeBtn.textContent = 'Remove';
            removeBtn.className = 'main-btn compact danger';
            if (user.username.toLowerCase() === 'admin') {
                removeBtn.disabled = true;
                removeBtn.title = 'Default admin cannot be removed';
            } else {
                removeBtn.addEventListener('click', () => deleteUser(user.username));
            }
            actions.appendChild(removeBtn);

            row.appendChild(name);
            row.appendChild(role);
            row.appendChild(actions);
            container.appendChild(row);
        });
        listEl.innerHTML = '';
        listEl.appendChild(container);
    }

    async function deleteUser(username) {
        if (!confirm(`Remove user ${username}?`)) return;
        try {
            const res = await fetch(`/api/users/${encodeURIComponent(username)}`, {
                method: 'DELETE',
                headers: { ...BridgeAuth.getAuthHeaders() }
            });
            if (!res.ok) {
                const body = await res.json().catch(() => ({}));
                setStatus(body.message || 'Unable to remove user', 'error');
                return;
            }
            setStatus('User removed.', 'info');
            loadUsers();
        } catch (err) {
            setStatus('Network error while removing user.', 'error');
        }
    }

    function setStatus(text, type) {
        if (!statusEl) return;
        statusEl.textContent = text;
        statusEl.className = `message ${type || ''}`;
    }

    function applyHandPreviewFromForm() {
        if (!handForm) return;
        const date = handForm.handDate.value;
        const dealer = handForm.handDealer.value;
        const hands = {
            N: handForm.handNorth.value.trim(),
            E: handForm.handEast.value.trim(),
            S: handForm.handSouth.value.trim(),
            W: handForm.handWest.value.trim()
        };
        const validation = validateHands(hands);
        if (!validation.valid) {
            showValidation(validation.errors);
            setHandStatus('Fix the highlighted issues before applying.', 'error');
            return;
        }
        showValidation([]);
        const vuln = computeVulnerabilityForDate(date);
        renderHandPreview(hands, dealer, vuln, handPreview);
        setHandStatus('Preview updated.', 'info');
    }

    function renderHandPreview(hands, dealer, vulnerability, targetEl) {
        if (!targetEl) return;
        const seatNames = { N: 'North', E: 'East', S: 'South (You)', W: 'West' };
        const suitsOrder = ['S', 'H', 'D', 'C'];
        const suitSymbols = { S: '♠', H: '♥', D: '♦', C: '♣' };
        const suitColors = { S: '#000', H: '#d63031', D: '#d63031', C: '#000' };
        const parsed = {};
        ['N', 'E', 'S', 'W'].forEach((seat) => {
            parsed[seat] = parseHand(hands[seat] || '');
        });

        const overlayDealer = dealer ? seatLabel(dealer) : 'South';
        const vulnLabel = vulnerability ? vulnerabilityLabel(vulnerability) : 'None';

        const grid = document.createElement('div');
        grid.className = 'hands-grid';

        const overlay = document.createElement('div');
        overlay.className = 'overlay-badges';
        overlay.style.gridArea = 'center';
        const dealerBadge = document.createElement('div');
        dealerBadge.className = 'badge badge-dealer';
        dealerBadge.textContent = `Dealer: ${overlayDealer}`;
        const vulnBadge = document.createElement('div');
        vulnBadge.className = `badge badge-vul vul-${vulnerability || 'none'}`;
        vulnBadge.textContent = `Vul: ${vulnLabel}`;
        overlay.appendChild(dealerBadge);
        overlay.appendChild(vulnBadge);
        grid.appendChild(overlay);

        const seatOrder = ['N', 'E', 'W', 'S'];
        seatOrder.forEach((seat) => {
            const card = document.createElement('div');
            card.className = 'hand-display';
            card.classList.add(`seat-${seat.toLowerCase()}`);
            card.style.gridArea = seat === 'N' ? 'north' : seat === 'E' ? 'east' : seat === 'W' ? 'west' : 'south';
            const title = document.createElement('div');
            title.className = 'hand-title';
            title.textContent = seatNames[seat];
            if (seat === 'S') title.textContent = 'South (You)';
            card.appendChild(title);

            const body = document.createElement('div');
            suitsOrder.forEach((suitCode) => {
                const row = document.createElement('div');
                row.className = 'hand-suit';
                const symbol = document.createElement('span');
                symbol.className = 'suit-symbol';
                symbol.style.color = suitColors[suitCode];
                symbol.textContent = suitSymbols[suitCode];
                const cards = document.createElement('span');
                cards.className = 'suit-cards';
                const ranks = parsed[seat].suits[suitCode] || [];
                cards.textContent = formatSuitRanks(ranks);
                row.appendChild(symbol);
                row.appendChild(cards);
                body.appendChild(row);
            });
            const footer = document.createElement('div');
            footer.style.marginTop = '10px';
            footer.style.fontSize = '0.9em';
            footer.style.color = '#3498db';
            footer.textContent = `HCP: ${parsed[seat].hcp} | DP: ${parsed[seat].dp}`;
            body.appendChild(footer);
            card.appendChild(body);
            grid.appendChild(card);
        });

        targetEl.innerHTML = '';
        targetEl.appendChild(grid);
    }

    function formatSuitRanks(ranks) {
        const order = ['A', 'K', 'Q', 'J', 'T', '9', '8', '7', '6', '5', '4', '3', '2'];
        const set = new Set(ranks || []);
        return order.filter((r) => set.has(r)).join(' ') || '—';
    }

    function computeVulnerabilityForDate(dateStr) {
        if (!dateStr) return 'none';
        const d = new Date(`${dateStr}T00:00:00`);
        if (Number.isNaN(d.getTime())) return 'none';
        const day = d.getDay();
        const schedule = ['none', 'ns', 'ew', 'both', 'none', 'none', 'none'];
        return schedule[day] || 'none';
    }

    function vulnerabilityLabel(v) {
        const map = { none: 'None', ns: 'N-S', ew: 'E-W', both: 'Both' };
        return map[v] || 'None';
    }

    function weekStartFromDate(dateObj) {
        const ref = new Date(dateObj);
        const day = ref.getDay();
        const sunday = new Date(ref);
        sunday.setDate(ref.getDate() - day);
        sunday.setHours(0, 0, 0, 0);
        return sunday;
    }

    function buildWeekOptions() {
        const options = [];
        const first = new Date(`${FIRST_WEEK_START}T00:00:00Z`);
        const today = weekStartFromDate(new Date());
        for (let cursor = new Date(today); cursor >= first; cursor.setDate(cursor.getDate() - 7)) {
            options.push(toISODateLocal(cursor));
        }
        return options;
    }

    function populateWeekSelectors() {
        const options = buildWeekOptions();
        const min = options[options.length - 1] || FIRST_WEEK_START;
        const max = options[0];
        [resultsWeekSelect, historyWeekSelect].forEach((input) => {
            if (!input) return;
            input.min = min;
            input.max = max;
            input.step = 7;
            input.value = max;
        });
        if (resultsWeekSelect) loadWeeklyResults(resultsWeekSelect.value);
        if (historyWeekSelect) loadHistoryWeek(historyWeekSelect.value);
    }

    async function loadHandForDate(date, previewTarget, options = {}) {
        if (!date) return;
        const target = previewTarget || handPreview;
        if (target) target.textContent = 'Loading hand...';
        try {
            const res = await fetch(`/api/hands/day?date=${encodeURIComponent(date)}`, { headers: { ...BridgeAuth.getAuthHeaders() } });
            const body = await res.json().catch(() => ({}));
            if (!res.ok) {
                if (target) target.textContent = body.message || 'Unable to load hand for that date.';
                return;
            }
            updatePreviewHeading(previewTarget, body.date || date);
            if (options.syncForm && handForm) {
                handForm.handDate.value = body.date;
                handForm.handDealer.value = body.dealer;
                handForm.handNorth.value = body.hands.N;
                handForm.handEast.value = body.hands.E;
                handForm.handSouth.value = body.hands.S;
                handForm.handWest.value = body.hands.W;
                updateAllHandStats();
            }
            renderHandPreview(body.hands, body.dealer, body.vulnerability, target);
        } catch (err) {
            if (target) target.textContent = 'Network error while loading hand.';
        }
    }

    function updatePreviewHeading(previewTarget, dateText) {
        const map = new Map([
            [weekHandPreview, weekHandHeading],
            [nextWeekHandPreview, nextWeekHandHeading],
            [weekAfterHandPreview, weekAfterHandHeading],
            [historyHandPreview, historyHandHeading],
            [futureWeekHandPreview, futureHandHeading]
        ]);
        const heading = map.get(previewTarget);
        if (!heading) return;
        heading.textContent = dateText ? `Hand for ${dateText}` : 'Hand for selected date';
    }

    async function loadHistoryWeek(start) {
        if (!historyWeekTable) return;
        historyWeekTable.textContent = 'Loading week...';
        const query = start ? `?start=${encodeURIComponent(start)}` : '';
        try {
            const res = await fetch(`/api/hands/week${query}`, { headers: { ...BridgeAuth.getAuthHeaders() } });
            const body = await res.json().catch(() => ({}));
            if (!res.ok) {
                historyWeekTable.textContent = body.message || 'Unable to load week.';
                return;
            }
            renderHistoryWeek(body.week || []);
        } catch (err) {
            historyWeekTable.textContent = 'Network error while loading week.';
        }
    }

    function renderHistoryWeek(week) {
        if (!week || !week.length) {
            historyWeekTable.textContent = 'No data for that week.';
            return;
        }
        const table = document.createElement('div');
        table.className = 'week-grid';
        week.forEach((day) => {
            const card = document.createElement('div');
            card.className = 'user-card';
            const heading = document.createElement('div');
            heading.className = 'user-card-row';
            const title = document.createElement('div');
            title.className = 'user-name';
            title.textContent = day.date;
            const badge = document.createElement('span');
            badge.className = 'badge role-' + (day.hasHand ? 'admin' : 'player');
            badge.textContent = day.hasHand ? 'Ready' : 'Unassigned';
            heading.appendChild(title);
            heading.appendChild(badge);
            const meta = document.createElement('div');
            meta.className = 'muted';
            meta.textContent = `Dealer ${day.dealer || '-'} • Vul ${day.vulnerability}`;
            const actions = document.createElement('div');
            actions.className = 'daily-actions';
            const viewBtn = document.createElement('button');
            viewBtn.className = 'main-btn compact';
            viewBtn.type = 'button';
            viewBtn.textContent = 'View hand';
            viewBtn.disabled = !day.hasHand;
            viewBtn.addEventListener('click', () => loadHandForDate(day.date, historyHandPreview, { syncForm: false }));
            actions.appendChild(viewBtn);
            card.appendChild(heading);
            card.appendChild(meta);
            card.appendChild(actions);
            table.appendChild(card);
        });
        historyWeekTable.innerHTML = '';
        historyWeekTable.appendChild(table);
    }

    async function loadWeeklyResults(start) {
        if (!resultsGrid || !resultsStatus) return;
        resultsGrid.textContent = '';
        resultsStatus.textContent = 'Loading results...';
        resultsStatus.className = 'message info';
        try {
            const query = start ? `?start=${encodeURIComponent(start)}` : '';
            const res = await fetch(`/api/hands/results/week${query}`, { headers: { ...BridgeAuth.getAuthHeaders() } });
            const body = await res.json().catch(() => ({}));
            if (!res.ok) {
                resultsStatus.textContent = body.message || 'Unable to load results.';
                resultsStatus.className = 'message error';
                return;
            }
            renderResultsGrid(body.dates || [], body.results || []);
            resultsStatus.textContent = 'Updated.';
            resultsStatus.className = 'message info';
        } catch (err) {
            resultsStatus.textContent = 'Network error loading results.';
            resultsStatus.className = 'message error';
        }
    }

    function renderResultsGrid(dates, rows) {
        if (!resultsGrid) return;
        resultsGrid.innerHTML = '';
        if (!dates.length) {
            resultsGrid.textContent = 'No dates for this week yet.';
            return;
        }
        const table = document.createElement('table');
        table.className = 'results-table';
        const thead = document.createElement('thead');
        const headRow = document.createElement('tr');
        const thName = document.createElement('th');
        thName.textContent = 'Player';
        headRow.appendChild(thName);
        dates.forEach((d) => {
            const th = document.createElement('th');
            th.textContent = d;
            headRow.appendChild(th);
        });
        thead.appendChild(headRow);
        table.appendChild(thead);

        const tbody = document.createElement('tbody');
        rows.forEach((row) => {
            const tr = document.createElement('tr');
            const nameTd = document.createElement('td');
            nameTd.textContent = row.nickname || row.username;
            tr.appendChild(nameTd);
            dates.forEach((d) => {
                const td = document.createElement('td');
                const val = row.scores && Object.prototype.hasOwnProperty.call(row.scores, d) ? row.scores[d] : null;
                td.textContent = (val === null || typeof val === 'undefined') ? '—' : val;
                tr.appendChild(td);
            });
            tbody.appendChild(tr);
        });
        table.appendChild(tbody);
        resultsGrid.appendChild(table);
    }

    // Initialize default stats on load
    updateAllHandStats();
});
