// ===== BabyTrack App =====
(function () {
    'use strict';

    // --- Data Store ---
    const STORAGE_KEY = 'babytrack_data';
    const SETTINGS_KEY = 'babytrack_settings';

    const defaultSettings = {
        babyName: 'Mon Bébé',
        birthDate: '',
        defaultMl: 90,
    };

    function loadSettings() {
        try {
            const raw = localStorage.getItem(SETTINGS_KEY);
            return raw ? { ...defaultSettings, ...JSON.parse(raw) } : { ...defaultSettings };
        } catch {
            return { ...defaultSettings };
        }
    }

    function saveSettings(settings) {
        localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
        broadcastUpdate();
    }

    function loadEntries() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            return raw ? JSON.parse(raw) : [];
        } catch {
            return [];
        }
    }

    function saveEntries(entries) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
        broadcastUpdate();
    }

    function addEntry(entry) {
        const entries = loadEntries();
        entry.id = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
        entries.push(entry);
        entries.sort((a, b) => new Date(b.time) - new Date(a.time));
        saveEntries(entries);
        return entry;
    }

    function deleteEntry(id) {
        const entries = loadEntries().filter(e => e.id !== id);
        saveEntries(entries);
    }

    // --- Cross-tab sync via BroadcastChannel ---
    let channel = null;
    try {
        channel = new BroadcastChannel('babytrack_sync');
        channel.onmessage = () => {
            renderAll();
        };
    } catch {
        // BroadcastChannel not supported
    }

    function broadcastUpdate() {
        if (channel) {
            channel.postMessage({ type: 'update', timestamp: Date.now() });
        }
    }

    // --- Date Helpers ---
    function todayStr() {
        return formatDateStr(new Date());
    }

    function formatDateStr(date) {
        const y = date.getFullYear();
        const m = String(date.getMonth() + 1).padStart(2, '0');
        const d = String(date.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
    }

    function formatTime(isoStr) {
        const d = new Date(isoStr);
        return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    }

    function formatDateLabel(dateStr) {
        const today = todayStr();
        const yesterday = formatDateStr(new Date(Date.now() - 86400000));
        if (dateStr === today) return "Aujourd'hui";
        if (dateStr === yesterday) return 'Hier';
        const d = new Date(dateStr + 'T00:00:00');
        return d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
    }

    function getEntriesForDate(dateStr) {
        return loadEntries().filter(e => {
            const entryDate = formatDateStr(new Date(e.time));
            return entryDate === dateStr;
        });
    }

    function setDateTimeToNow(input) {
        const now = new Date();
        const offset = now.getTimezoneOffset();
        const local = new Date(now.getTime() - offset * 60000);
        input.value = local.toISOString().slice(0, 16);
    }

    // --- DOM References ---
    const $ = (sel) => document.querySelector(sel);
    const $$ = (sel) => document.querySelectorAll(sel);

    // --- State ---
    let currentViewDate = todayStr();
    let pendingDeleteId = null;
    let currentStatsPeriod = 7;

    // --- Init ---
    function init() {
        renderAll();
        bindEvents();
    }

    function renderAll() {
        renderBabyName();
        renderSummary();
        renderTimeline();
        renderStats();
    }

    // --- Render: Baby Name ---
    function renderBabyName() {
        const settings = loadSettings();
        const display = $('#baby-name-display');
        let text = settings.babyName || 'Mon Bébé';
        if (settings.birthDate) {
            const birth = new Date(settings.birthDate + 'T00:00:00');
            const now = new Date();
            const diffDays = Math.floor((now - birth) / 86400000);
            if (diffDays >= 0) {
                if (diffDays < 30) {
                    text += ` (${diffDays} jour${diffDays > 1 ? 's' : ''})`;
                } else {
                    const months = Math.floor(diffDays / 30);
                    text += ` (${months} mois)`;
                }
            }
        }
        display.textContent = text;
    }

    // --- Render: Summary ---
    function renderSummary() {
        const entries = getEntriesForDate(todayStr());
        const bottles = entries.filter(e => e.type === 'bottle');
        const diapers = entries.filter(e => e.type === 'diaper');

        const totalMl = bottles.reduce((sum, b) => sum + (b.ml || 0), 0);
        const peeCount = diapers.filter(d => d.diaperType === 'pipi' || d.diaperType === 'mixte').length;
        const pooCount = diapers.filter(d => d.diaperType === 'caca' || d.diaperType === 'mixte').length;

        $('#today-bottles').textContent = bottles.length;
        $('#today-bottles-ml').textContent = `${totalMl} ml au total`;
        $('#today-diapers').textContent = diapers.length;
        $('#today-diapers-detail').textContent = `${peeCount} pipi / ${pooCount} caca`;
    }

    // --- Render: Timeline ---
    function renderTimeline() {
        const timeline = $('#timeline');
        const entries = getEntriesForDate(currentViewDate);
        const emptyState = $('#empty-timeline');
        const dateLabel = $('#current-date');

        dateLabel.textContent = formatDateLabel(currentViewDate);

        // Disable next button if viewing today
        const nextBtn = $('#btn-next-day');
        nextBtn.disabled = currentViewDate >= todayStr();

        if (entries.length === 0) {
            timeline.innerHTML = '';
            timeline.appendChild(emptyState);
            emptyState.style.display = '';
            return;
        }

        timeline.innerHTML = '';
        entries.forEach(entry => {
            const item = document.createElement('div');
            item.className = 'timeline-item';
            item.dataset.id = entry.id;

            if (entry.type === 'bottle') {
                item.innerHTML = `
                    <div class="timeline-icon bottle">🍼</div>
                    <div class="timeline-details">
                        <div class="timeline-title">${entry.ml} ml</div>
                        <div class="timeline-parent">${entry.parent === 'maman' ? '👩' : '👨'} ${entry.parent}</div>
                        ${entry.note ? `<div class="timeline-note">${escapeHtml(entry.note)}</div>` : ''}
                    </div>
                    <div class="timeline-time">${formatTime(entry.time)}</div>
                    <button class="timeline-delete" data-id="${entry.id}" title="Supprimer">&times;</button>
                `;
            } else {
                const typeEmoji = entry.diaperType === 'pipi' ? '💧' : entry.diaperType === 'caca' ? '💩' : '💧💩';
                const typeLabel = entry.diaperType === 'mixte' ? 'Pipi + Caca' : entry.diaperType.charAt(0).toUpperCase() + entry.diaperType.slice(1);
                item.innerHTML = `
                    <div class="timeline-icon diaper">🧷</div>
                    <div class="timeline-details">
                        <div class="timeline-title">${typeEmoji} ${typeLabel}</div>
                        <div class="timeline-parent">${entry.parent === 'maman' ? '👩' : '👨'} ${entry.parent}</div>
                        ${entry.note ? `<div class="timeline-note">${escapeHtml(entry.note)}</div>` : ''}
                    </div>
                    <div class="timeline-time">${formatTime(entry.time)}</div>
                    <button class="timeline-delete" data-id="${entry.id}" title="Supprimer">&times;</button>
                `;
            }

            timeline.appendChild(item);
        });
    }

    function escapeHtml(str) {
        const div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    }

    // --- Render: Stats ---
    function renderStats() {
        const allEntries = loadEntries();
        const now = new Date();
        const periodStart = new Date(now);
        periodStart.setDate(periodStart.getDate() - currentStatsPeriod + 1);
        periodStart.setHours(0, 0, 0, 0);

        const periodEntries = allEntries.filter(e => new Date(e.time) >= periodStart);
        const bottles = periodEntries.filter(e => e.type === 'bottle');
        const diapers = periodEntries.filter(e => e.type === 'diaper');

        const days = currentStatsPeriod;
        const totalMl = bottles.reduce((s, b) => s + (b.ml || 0), 0);
        const totalPoo = diapers.filter(d => d.diaperType === 'caca' || d.diaperType === 'mixte').length;
        const totalPee = diapers.filter(d => d.diaperType === 'pipi' || d.diaperType === 'mixte').length;

        $('#stat-avg-bottles').textContent = bottles.length ? (bottles.length / days).toFixed(1) : '-';
        $('#stat-avg-ml').textContent = totalMl ? Math.round(totalMl / days) : '-';
        $('#stat-total-bottles').textContent = bottles.length || '-';
        $('#stat-total-ml').textContent = totalMl ? `${totalMl} ml` : '-';

        $('#stat-avg-diapers').textContent = diapers.length ? (diapers.length / days).toFixed(1) : '-';
        $('#stat-pee-ratio').textContent = diapers.length ? Math.round((totalPee / diapers.length) * 100) + '%' : '-';
        $('#stat-total-diapers').textContent = diapers.length || '-';
        $('#stat-poo-count').textContent = totalPoo || '-';

        renderCharts(days, periodStart);
    }

    // --- Charts (simple canvas bars) ---
    function renderCharts(days, periodStart) {
        renderBarChart('chart-bottles', days, periodStart, 'bottle', '#0984e3', (entries) => entries.length);
        renderBarChart('chart-diapers', days, periodStart, 'diaper', '#00b894', (entries) => entries.length);
    }

    function renderBarChart(canvasId, days, periodStart, type, color, valueFn) {
        const canvas = document.getElementById(canvasId);
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        const dpr = window.devicePixelRatio || 1;
        const rect = canvas.parentElement.getBoundingClientRect();

        canvas.width = rect.width * dpr;
        canvas.height = rect.height * dpr;
        ctx.scale(dpr, dpr);

        const w = rect.width;
        const h = rect.height;
        const allEntries = loadEntries();

        // Build daily data
        const data = [];
        const labels = [];
        for (let i = 0; i < days; i++) {
            const d = new Date(periodStart);
            d.setDate(d.getDate() + i);
            const dateStr = formatDateStr(d);
            const dayEntries = allEntries.filter(e => {
                return e.type === type && formatDateStr(new Date(e.time)) === dateStr;
            });
            data.push(valueFn(dayEntries));
            labels.push(d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }));
        }

        const maxVal = Math.max(...data, 1);
        const barWidth = Math.max(4, (w - 40) / days - 4);
        const startX = 35;
        const chartH = h - 30;

        // Clear
        ctx.clearRect(0, 0, w, h);

        // Y-axis labels
        ctx.fillStyle = '#999';
        ctx.font = '10px sans-serif';
        ctx.textAlign = 'right';
        for (let i = 0; i <= 4; i++) {
            const val = Math.round((maxVal / 4) * i);
            const y = chartH - (chartH - 10) * (i / 4);
            ctx.fillText(val, 28, y + 3);
            ctx.strokeStyle = '#eee';
            ctx.lineWidth = 0.5;
            ctx.beginPath();
            ctx.moveTo(startX, y);
            ctx.lineTo(w, y);
            ctx.stroke();
        }

        // Bars
        const spacing = (w - startX) / days;
        data.forEach((val, i) => {
            const barH = val > 0 ? Math.max(2, ((chartH - 10) * val) / maxVal) : 0;
            const x = startX + i * spacing + (spacing - barWidth) / 2;
            const y = chartH - barH;

            ctx.fillStyle = color;
            ctx.globalAlpha = 0.8;
            ctx.beginPath();
            const radius = Math.min(3, barWidth / 2);
            ctx.moveTo(x + radius, y);
            ctx.lineTo(x + barWidth - radius, y);
            ctx.quadraticCurveTo(x + barWidth, y, x + barWidth, y + radius);
            ctx.lineTo(x + barWidth, chartH);
            ctx.lineTo(x, chartH);
            ctx.lineTo(x, y + radius);
            ctx.quadraticCurveTo(x, y, x + radius, y);
            ctx.fill();
            ctx.globalAlpha = 1;

            // X label (show some)
            if (days <= 7 || i % Math.ceil(days / 7) === 0) {
                ctx.fillStyle = '#999';
                ctx.font = '9px sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText(labels[i], x + barWidth / 2, h - 4);
            }
        });
    }

    // --- Modal Helpers ---
    function openModal(id) {
        const modal = $(`#${id}`);
        modal.classList.add('show');
        document.body.style.overflow = 'hidden';
    }

    function closeModal(id) {
        const modal = $(`#${id}`);
        modal.classList.remove('show');
        document.body.style.overflow = '';
    }

    function closeAllModals() {
        $$('.modal-overlay').forEach(m => m.classList.remove('show'));
        document.body.style.overflow = '';
    }

    // --- Toast ---
    function showToast(message) {
        const toast = $('#toast');
        toast.textContent = message;
        toast.classList.add('show');
        clearTimeout(toast._timeout);
        toast._timeout = setTimeout(() => toast.classList.remove('show'), 2500);
    }

    // --- Event Binding ---
    function bindEvents() {
        // Quick actions
        $('#btn-add-bottle').addEventListener('click', () => {
            const settings = loadSettings();
            $('#bottle-ml').value = settings.defaultMl || 90;
            setDateTimeToNow($('#bottle-time'));
            // Reset parent buttons
            $$('#modal-bottle .parent-btn').forEach(b => b.classList.remove('active'));
            $$('#modal-bottle .parent-btn')[0].classList.add('active');
            $('#bottle-note').value = '';
            openModal('modal-bottle');
        });

        $('#btn-add-diaper').addEventListener('click', () => {
            setDateTimeToNow($('#diaper-time'));
            // Reset selections
            $$('#modal-diaper .diaper-type-btn').forEach(b => b.classList.remove('active'));
            $$('#modal-diaper .diaper-type-btn')[0].classList.add('active');
            $$('#modal-diaper .parent-btn').forEach(b => b.classList.remove('active'));
            $$('#modal-diaper .parent-btn')[0].classList.add('active');
            $('#diaper-note').value = '';
            openModal('modal-diaper');
        });

        // Quantity buttons
        $$('.qty-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const input = $('#bottle-ml');
                const delta = parseInt(btn.dataset.delta);
                const newVal = Math.max(0, Math.min(500, parseInt(input.value || 0) + delta));
                input.value = newVal;
            });
        });

        $$('.quick-qty-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                $('#bottle-ml').value = btn.dataset.value;
            });
        });

        // Diaper type buttons
        $$('.diaper-type-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                $$('.diaper-type-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
            });
        });

        // Parent buttons (both modals)
        $$('.parent-selector').forEach(selector => {
            selector.querySelectorAll('.parent-btn').forEach(btn => {
                btn.addEventListener('click', () => {
                    selector.querySelectorAll('.parent-btn').forEach(b => b.classList.remove('active'));
                    btn.classList.add('active');
                });
            });
        });

        // Save bottle
        $('#btn-save-bottle').addEventListener('click', () => {
            const ml = parseInt($('#bottle-ml').value) || 0;
            const time = $('#bottle-time').value;
            const note = $('#bottle-note').value.trim();
            const parent = $('#modal-bottle .parent-btn.active')?.dataset.parent || 'maman';

            if (ml <= 0) {
                showToast('Veuillez indiquer une quantité');
                return;
            }

            addEntry({
                type: 'bottle',
                ml,
                time: new Date(time).toISOString(),
                note,
                parent,
            });

            closeModal('modal-bottle');
            renderAll();
            showToast(`🍼 ${ml} ml enregistré`);
        });

        // Save diaper
        $('#btn-save-diaper').addEventListener('click', () => {
            const diaperType = $('#modal-diaper .diaper-type-btn.active')?.dataset.type || 'pipi';
            const time = $('#diaper-time').value;
            const note = $('#diaper-note').value.trim();
            const parent = $('#modal-diaper .parent-btn.active')?.dataset.parent || 'maman';

            addEntry({
                type: 'diaper',
                diaperType,
                time: new Date(time).toISOString(),
                note,
                parent,
            });

            closeModal('modal-diaper');
            renderAll();
            const emoji = diaperType === 'pipi' ? '💧' : diaperType === 'caca' ? '💩' : '💧💩';
            showToast(`${emoji} Couche enregistrée`);
        });

        // Delete entries
        $('#timeline').addEventListener('click', (e) => {
            const btn = e.target.closest('.timeline-delete');
            if (!btn) return;
            pendingDeleteId = btn.dataset.id;
            $('#confirm-message').textContent = 'Voulez-vous supprimer cette entrée ?';
            openModal('modal-confirm');
        });

        $('#btn-confirm-ok').addEventListener('click', () => {
            if (pendingDeleteId) {
                deleteEntry(pendingDeleteId);
                pendingDeleteId = null;
                closeModal('modal-confirm');
                renderAll();
                showToast('Entrée supprimée');
            }
        });

        $('#btn-confirm-cancel').addEventListener('click', () => {
            pendingDeleteId = null;
            closeModal('modal-confirm');
        });

        // Date navigation
        $('#btn-prev-day').addEventListener('click', () => {
            const d = new Date(currentViewDate + 'T00:00:00');
            d.setDate(d.getDate() - 1);
            currentViewDate = formatDateStr(d);
            renderTimeline();
        });

        $('#btn-next-day').addEventListener('click', () => {
            if (currentViewDate >= todayStr()) return;
            const d = new Date(currentViewDate + 'T00:00:00');
            d.setDate(d.getDate() + 1);
            currentViewDate = formatDateStr(d);
            renderTimeline();
        });

        // Tabs
        $$('.tab').forEach(tab => {
            tab.addEventListener('click', () => {
                $$('.tab').forEach(t => t.classList.remove('active'));
                $$('.tab-content').forEach(c => c.classList.remove('active'));
                tab.classList.add('active');
                $(`#tab-${tab.dataset.tab}`).classList.add('active');
                if (tab.dataset.tab === 'stats') renderStats();
            });
        });

        // Stats period
        $$('.stats-period-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                $$('.stats-period-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                currentStatsPeriod = parseInt(btn.dataset.period);
                renderStats();
            });
        });

        // Settings
        $('#btn-settings').addEventListener('click', () => {
            const settings = loadSettings();
            $('#settings-baby-name').value = settings.babyName || '';
            $('#settings-birth-date').value = settings.birthDate || '';
            $('#settings-default-ml').value = settings.defaultMl || 90;
            openModal('modal-settings');
        });

        $('#btn-save-settings').addEventListener('click', () => {
            const settings = {
                babyName: $('#settings-baby-name').value.trim() || 'Mon Bébé',
                birthDate: $('#settings-birth-date').value || '',
                defaultMl: parseInt($('#settings-default-ml').value) || 90,
            };
            saveSettings(settings);
            closeModal('modal-settings');
            renderAll();
            showToast('Paramètres enregistrés');
        });

        // Edit baby name inline
        $('#btn-edit-name').addEventListener('click', () => {
            const settings = loadSettings();
            const newName = prompt('Nom du bébé :', settings.babyName);
            if (newName !== null && newName.trim()) {
                settings.babyName = newName.trim();
                saveSettings(settings);
                renderBabyName();
            }
        });

        // Sync button
        $('#btn-sync').addEventListener('click', () => {
            openModal('modal-sync');
        });

        // Share data
        $('#btn-share-data').addEventListener('click', () => {
            const data = {
                entries: loadEntries(),
                settings: loadSettings(),
                exportDate: new Date().toISOString(),
            };
            const json = JSON.stringify(data, null, 2);
            const blob = new Blob([json], { type: 'application/json' });

            if (navigator.share) {
                const file = new File([blob], 'babytrack-data.json', { type: 'application/json' });
                navigator.share({
                    title: 'BabyTrack - Données',
                    text: 'Données de suivi bébé',
                    files: [file],
                }).catch(() => {
                    // Fallback: download
                    downloadBlob(blob, 'babytrack-data.json');
                });
            } else {
                downloadBlob(blob, 'babytrack-data.json');
            }
        });

        // Export
        $('#btn-export').addEventListener('click', () => {
            const data = {
                entries: loadEntries(),
                settings: loadSettings(),
                exportDate: new Date().toISOString(),
            };
            const json = JSON.stringify(data, null, 2);
            const blob = new Blob([json], { type: 'application/json' });
            downloadBlob(blob, `babytrack-export-${todayStr()}.json`);
            showToast('Données exportées');
        });

        // Import
        $('#btn-import').addEventListener('click', () => {
            $('#import-file').click();
        });

        $('#import-file').addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (!file) return;

            const reader = new FileReader();
            reader.onload = (ev) => {
                try {
                    const data = JSON.parse(ev.target.result);
                    if (data.entries && Array.isArray(data.entries)) {
                        // Merge entries (avoid duplicates by id)
                        const existing = loadEntries();
                        const existingIds = new Set(existing.map(e => e.id));
                        const newEntries = data.entries.filter(e => !existingIds.has(e.id));
                        const merged = [...existing, ...newEntries];
                        merged.sort((a, b) => new Date(b.time) - new Date(a.time));
                        saveEntries(merged);

                        if (data.settings) {
                            saveSettings({ ...loadSettings(), ...data.settings });
                        }

                        renderAll();
                        showToast(`${newEntries.length} nouvelles entrées importées`);
                    } else {
                        showToast('Fichier invalide');
                    }
                } catch {
                    showToast('Erreur lors de l\'import');
                }
                e.target.value = '';
            };
            reader.readAsText(file);
        });

        // Clear data
        $('#btn-clear-data').addEventListener('click', () => {
            pendingDeleteId = '__clear_all__';
            $('#confirm-message').textContent = 'Voulez-vous effacer TOUTES les données ? Cette action est irréversible.';
            openModal('modal-confirm');
        });

        // Override confirm for clear all
        const origConfirm = $('#btn-confirm-ok').onclick;
        $('#btn-confirm-ok').addEventListener('click', () => {
            if (pendingDeleteId === '__clear_all__') {
                localStorage.removeItem(STORAGE_KEY);
                localStorage.removeItem(SETTINGS_KEY);
                pendingDeleteId = null;
                closeModal('modal-confirm');
                closeModal('modal-settings');
                renderAll();
                showToast('Toutes les données ont été effacées');
            }
        });

        // Close modals
        $$('.btn-close-modal').forEach(btn => {
            btn.addEventListener('click', () => {
                closeAllModals();
            });
        });

        $$('.btn-cancel').forEach(btn => {
            btn.addEventListener('click', () => {
                closeAllModals();
            });
        });

        // Close modal on overlay click
        $$('.modal-overlay').forEach(overlay => {
            overlay.addEventListener('click', (e) => {
                if (e.target === overlay) {
                    closeAllModals();
                }
            });
        });

        // Keyboard: Escape to close modals
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') closeAllModals();
        });

        // Window resize: re-render charts
        window.addEventListener('resize', () => {
            if ($('#tab-stats').classList.contains('active')) {
                renderStats();
            }
        });
    }

    // --- Helpers ---
    function downloadBlob(blob, filename) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }

    // --- Start ---
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
