// ===== İlaç Takip Sistemi - app.js =====
(function () {
    'use strict';

    let medications = JSON.parse(localStorage.getItem('medications') || '[]');
    let takenLog = JSON.parse(localStorage.getItem('takenLog') || '{}');
    let calendarMonth = new Date().getMonth();
    let calendarYear = new Date().getFullYear();
    let editingMedId = null;
    let deletingMedId = null;
    let currentDayDetailDate = null;

    const $ = (s) => document.querySelector(s);
    const $$ = (s) => document.querySelectorAll(s);

    const todayDateEl = $('#todayDate');
    const todayMedsListEl = $('#todayMedsList');
    const emptyStateEl = $('#emptyState');
    const calendarGridEl = $('#calendarGrid');
    const calendarMonthLabel = $('#calendarMonthLabel');
    const allMedsGridEl = $('#allMedsGrid');
    const dayDetailEl = $('#dayDetail');
    const dayDetailTitle = $('#dayDetailTitle');
    const dayDetailList = $('#dayDetailList');
    const alertsContainer = $('#alertsContainer');

    const medModal = $('#medModal');
    const modalTitle = $('#modalTitle');
    const medForm = $('#medForm');
    const medNameInput = $('#medName');
    const medDosageInput = $('#medDosage');
    const medFreqSelect = $('#medFrequency');
    const weeklyDaysGroup = $('#weeklyDaysGroup');
    const colorSelector = $('#colorSelector');
    const medNotesInput = $('#medNotes');
    const medQuantityInput = $('#medQuantity');
    const medUnitSelect = $('#medUnit');
    const medStartDateInput = $('#medStartDate');

    const deleteModal = $('#deleteModal');
    const deleteMedNameEl = $('#deleteMedName');

    const MONTHS_TR = ['Ocak','Şubat','Mart','Nisan','Mayıs','Haziran','Temmuz','Ağustos','Eylül','Ekim','Kasım','Aralık'];
    const DAYS_TR = ['Paz','Pzt','Sal','Çar','Per','Cum','Cmt'];
    const DAYS_FULL = ['Pazar','Pazartesi','Salı','Çarşamba','Perşembe','Cuma','Cumartesi'];
    const FREQ_LABELS = {
        '3_daily':'Günde 3 kez','2_daily':'Günde 2 kez','1_daily':'Günde 1 kez',
        'every_other_day':'2 günde 1','2_weekly':'Haftada 2 kez','1_weekly':'Haftada 1 kez'
    };

    function generateId() { return Date.now().toString(36) + Math.random().toString(36).slice(2,7); }

    function dateKey(date) {
        const d = new Date(date);
        return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    }

    function today() { return dateKey(new Date()); }

    function getDosesPerDay(freq) {
        if (freq === '3_daily') return 3;
        if (freq === '2_daily') return 2;
        return 1;
    }

    function isMedScheduledForDate(med, date) {
        const d = new Date(date + 'T00:00:00');
        const startDate = new Date(med.startDate || med.createdAt);
        startDate.setHours(0,0,0,0);
        if (d < startDate) return false;
        const freq = med.frequency;
        if (freq === '3_daily' || freq === '2_daily' || freq === '1_daily') return true;
        if (freq === 'every_other_day') {
            const diff = Math.floor((d - startDate) / 86400000);
            return diff % 2 === 0;
        }
        if (freq === '1_weekly' || freq === '2_weekly') {
            return (med.weekdays || []).includes(d.getDay());
        }
        return false;
    }

    function getTakenCount(medId, dk) { return takenLog[`${dk}_${medId}`] || 0; }

    function setTakenCount(medId, dk, count) {
        const key = `${dk}_${medId}`;
        if (count <= 0) delete takenLog[key]; else takenLog[key] = count;
        saveTakenLog();
    }

    // Calculate total doses consumed for a medication
    function getTotalConsumed(med) {
        let total = 0;
        Object.keys(takenLog).forEach(key => {
            if (key.endsWith('_' + med.id)) total += takenLog[key];
        });
        return total;
    }

    function getRemainingStock(med) {
        if (!med.quantity) return null;
        return Math.max(0, med.quantity - getTotalConsumed(med));
    }

    function getStockStatus(med) {
        const remaining = getRemainingStock(med);
        if (remaining === null) return null;
        const pct = remaining / med.quantity;
        if (remaining === 0) return 'finished';
        if (pct <= 0.15) return 'critical';
        if (pct <= 0.3) return 'low';
        return 'ok';
    }

    function getEstimatedFinishDate(med) {
        const remaining = getRemainingStock(med);
        if (remaining === null || remaining === 0) return null;
        const dosesPerDay = getDosesPerDay(med.frequency);
        let dailyRate = dosesPerDay;
        if (med.frequency === 'every_other_day') dailyRate = dosesPerDay / 2;
        if (med.frequency === '1_weekly') dailyRate = dosesPerDay / 7;
        if (med.frequency === '2_weekly') dailyRate = (dosesPerDay * 2) / 7;
        if (dailyRate === 0) return null;
        const daysLeft = Math.ceil(remaining / dailyRate);
        const finish = new Date();
        finish.setDate(finish.getDate() + daysLeft);
        return { date: finish, daysLeft };
    }

    function saveMedications() { localStorage.setItem('medications', JSON.stringify(medications)); }
    function saveTakenLog() { localStorage.setItem('takenLog', JSON.stringify(takenLog)); }

    function escapeHtml(str) {
        const div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    }

    function getStockClass(med) {
        const s = getStockStatus(med);
        if (s === 'critical' || s === 'finished') return 'stock-critical';
        if (s === 'low') return 'stock-low';
        return 'stock-ok';
    }

    function stockBarHtml(med) {
        const remaining = getRemainingStock(med);
        if (remaining === null) return '';
        const pct = Math.round((remaining / med.quantity) * 100);
        const cls = getStockClass(med);
        return `<div class="stock-info">
            <div class="stock-bar-wrapper"><div class="stock-bar ${cls}" style="width:${pct}%"></div></div>
            <span class="stock-label ${cls}">${remaining}/${med.quantity} ${med.unit || 'adet'}</span>
        </div>`;
    }

    // --- Render: Header Date ---
    function renderHeaderDate() {
        const now = new Date();
        todayDateEl.textContent = `${now.getDate()} ${MONTHS_TR[now.getMonth()]} ${now.getFullYear()}, ${DAYS_FULL[now.getDay()]}`;
    }

    // --- Render: Alerts ---
    function renderAlerts() {
        let html = '';
        medications.forEach(med => {
            if (!med.quantity) return;
            const remaining = getRemainingStock(med);
            const status = getStockStatus(med);
            const finish = getEstimatedFinishDate(med);

            if (status === 'finished') {
                html += `<div class="alert-card alert-danger">
                    <span class="alert-icon">🚨</span>
                    <span class="alert-text"><strong>${escapeHtml(med.name)}</strong> bitti! Yenisini almayı unutmayın.</span>
                </div>`;
            } else if (status === 'critical') {
                html += `<div class="alert-card alert-danger">
                    <span class="alert-icon">⚠️</span>
                    <span class="alert-text"><strong>${escapeHtml(med.name)}</strong> bitmek üzere! Kalan: ${remaining} ${med.unit||'adet'}${finish ? ` — Tahmini bitiş: ${finish.daysLeft} gün` : ''}</span>
                </div>`;
            } else if (status === 'low') {
                html += `<div class="alert-card alert-warning">
                    <span class="alert-icon">📦</span>
                    <span class="alert-text"><strong>${escapeHtml(med.name)}</strong> azalıyor. Kalan: ${remaining} ${med.unit||'adet'}${finish ? ` — Tahmini bitiş: ${finish.daysLeft} gün` : ''}</span>
                </div>`;
            }
        });
        alertsContainer.innerHTML = html;
    }

    // --- Render: Today's Meds ---
    function renderTodayMeds() {
        const dk = today();
        const todayMeds = medications.filter(m => isMedScheduledForDate(m, dk));

        if (todayMeds.length === 0) {
            todayMedsListEl.style.display = 'none';
            emptyStateEl.style.display = 'block';
            if (medications.length > 0) {
                emptyStateEl.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" class="empty-icon"><polyline points="20 6 9 17 4 12"/></svg><p>Bugün alınacak ilaç yok</p><span>Bugün planlanmış ilaç bulunmuyor!</span>`;
            }
            return;
        }

        emptyStateEl.style.display = 'none';
        todayMedsListEl.style.display = 'flex';

        todayMedsListEl.innerHTML = todayMeds.map(med => {
            const doses = getDosesPerDay(med.frequency);
            const taken = getTakenCount(med.id, dk);
            const allTaken = taken >= doses;
            const remaining = getRemainingStock(med);
            const stockCls = getStockClass(med);

            return `<div class="med-card ${allTaken ? 'taken' : ''}" style="border-left-color:${med.color}">
                <div class="dose-slots">
                    ${Array.from({length:doses},(_,i) => `<button class="dose-slot ${i<taken?'taken':''}" data-med-id="${med.id}" data-dose-index="${i}" title="Doz ${i+1}">${i+1}</button>`).join('')}
                </div>
                <div class="med-info">
                    <div class="med-name">${escapeHtml(med.name)}</div>
                    <div class="med-detail">
                        <span>${FREQ_LABELS[med.frequency]}</span>
                        ${med.dosage ? `<span class="med-dose-tag">${escapeHtml(med.dosage)}</span>` : ''}
                        ${remaining !== null ? `<span class="stock-tag ${stockCls}">${remaining} ${med.unit||'adet'}</span>` : ''}
                    </div>
                    ${stockBarHtml(med)}
                </div>
                <div class="med-actions">
                    <button onclick="window._editMed('${med.id}')" title="Düzenle"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg></button>
                    <button onclick="window._deleteMed('${med.id}')" title="Sil"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>
                </div>
            </div>`;
        }).join('');
    }

    // --- Render: Calendar ---
    function renderCalendar() {
        calendarMonthLabel.textContent = `${MONTHS_TR[calendarMonth]} ${calendarYear}`;
        const firstDay = new Date(calendarYear, calendarMonth, 1);
        const lastDay = new Date(calendarYear, calendarMonth + 1, 0);
        let startDay = firstDay.getDay();
        startDay = startDay === 0 ? 6 : startDay - 1;

        let html = '';
        ['Pzt','Sal','Çar','Per','Cum','Cmt','Paz'].forEach(d => {
            html += `<div class="cal-day-header">${d}</div>`;
        });

        const prevLast = new Date(calendarYear, calendarMonth, 0);
        for (let i = startDay - 1; i >= 0; i--) {
            html += `<div class="cal-day other-month">${prevLast.getDate() - i}</div>`;
        }

        const todayKey = today();
        for (let d = 1; d <= lastDay.getDate(); d++) {
            const dk = dateKey(new Date(calendarYear, calendarMonth, d));
            const isToday = dk === todayKey;
            const status = getDayStatus(dk);
            html += `<div class="cal-day ${isToday ? 'today' : ''}" data-date="${dk}" onclick="window._showDayDetail('${dk}')">
                ${d}${status ? `<div class="cal-indicator status-${status}"></div>` : ''}
            </div>`;
        }

        const totalCells = startDay + lastDay.getDate();
        const remaining = totalCells % 7 === 0 ? 0 : 7 - (totalCells % 7);
        for (let i = 1; i <= remaining; i++) {
            html += `<div class="cal-day other-month">${i}</div>`;
        }
        calendarGridEl.innerHTML = html;
    }

    function getDayStatus(dk) {
        const scheduled = medications.filter(m => isMedScheduledForDate(m, dk));
        if (scheduled.length === 0) return null;
        let totalDoses = 0, takenDoses = 0;
        scheduled.forEach(m => {
            const d = getDosesPerDay(m.frequency);
            totalDoses += d;
            takenDoses += Math.min(getTakenCount(m.id, dk), d);
        });
        if (takenDoses === 0) return 'none';
        if (takenDoses >= totalDoses) return 'all';
        return 'partial';
    }

    // --- Day Detail (with retroactive dose toggles) ---
    window._showDayDetail = function (dk) {
        currentDayDetailDate = dk;
        const date = new Date(dk + 'T00:00:00');
        const scheduled = medications.filter(m => isMedScheduledForDate(m, dk));

        // Update selected day highlight
        $$('.cal-day.selected').forEach(el => el.classList.remove('selected'));
        const selectedDay = $(`.cal-day[data-date="${dk}"]`);
        if (selectedDay) selectedDay.classList.add('selected');

        if (scheduled.length === 0) { dayDetailEl.style.display = 'none'; return; }

        dayDetailTitle.textContent = `${date.getDate()} ${MONTHS_TR[date.getMonth()]} ${date.getFullYear()}, ${DAYS_FULL[date.getDay()]}`;

        dayDetailList.innerHTML = scheduled.map(med => {
            const doses = getDosesPerDay(med.frequency);
            const taken = getTakenCount(med.id, dk);

            return `<div class="day-detail-item">
                <span class="day-detail-dot" style="background:${med.color}"></span>
                <span>${escapeHtml(med.name)}</span>
                ${med.dosage ? `<span class="med-dose-tag">${escapeHtml(med.dosage)}</span>` : ''}
                <div class="day-detail-doses">
                    ${Array.from({length:doses},(_,i) => `<button class="day-detail-dose-btn ${i<taken?'taken':''}" data-med-id="${med.id}" data-dose-index="${i}" data-date="${dk}">${i+1}</button>`).join('')}
                </div>
            </div>`;
        }).join('');

        dayDetailEl.style.display = 'block';
    };

    // Retroactive dose toggle in day detail
    dayDetailList.addEventListener('click', function(e) {
        const btn = e.target.closest('.day-detail-dose-btn');
        if (!btn) return;
        const medId = btn.dataset.medId;
        const doseIndex = parseInt(btn.dataset.doseIndex);
        const dk = btn.dataset.date;
        const currentTaken = getTakenCount(medId, dk);

        if (doseIndex < currentTaken) {
            setTakenCount(medId, dk, doseIndex);
        } else {
            setTakenCount(medId, dk, doseIndex + 1);
        }

        // Re-render affected parts
        window._showDayDetail(dk);
        renderCalendar();
        if (dk === today()) renderTodayMeds();
        renderAlerts();
        renderAllMeds();
    });

    // --- Render: All Medications ---
    function renderAllMeds() {
        if (medications.length === 0) {
            allMedsGridEl.innerHTML = '<div class="empty-state"><p>Henüz ilaç eklenmedi</p></div>';
            return;
        }

        allMedsGridEl.innerHTML = medications.map(med => {
            const remaining = getRemainingStock(med);
            const finish = getEstimatedFinishDate(med);
            const stockCls = getStockClass(med);

            return `<div class="all-med-card" style="border-left-color:${med.color}">
                <div class="med-name">${escapeHtml(med.name)}</div>
                <div class="med-meta">
                    <span>📋 ${FREQ_LABELS[med.frequency]}</span>
                    ${med.dosage ? `<span>💊 ${escapeHtml(med.dosage)}</span>` : ''}
                    ${remaining !== null ? `<span>📦 Kalan: <strong class="${stockCls.replace('stock-','stock-label stock-')}">${remaining}/${med.quantity} ${med.unit||'adet'}</strong></span>` : ''}
                    ${finish ? `<span>📅 Tahmini bitiş: <span class="finish-badge ${finish.daysLeft <= 5 ? 'soon' : 'ok'}">${finish.daysLeft} gün (${finish.date.getDate()} ${MONTHS_TR[finish.date.getMonth()]})</span></span>` : ''}
                    ${remaining === 0 && med.quantity ? '<span>🚨 <strong style="color:var(--danger)">BİTTİ</strong></span>' : ''}
                    ${med.notes ? `<span>📝 ${escapeHtml(med.notes)}</span>` : ''}
                </div>
                ${stockBarHtml(med)}
                <div class="card-actions">
                    <button class="btn btn-secondary" onclick="window._editMed('${med.id}')">Düzenle</button>
                    <button class="btn btn-danger" onclick="window._deleteMed('${med.id}')">Sil</button>
                </div>
            </div>`;
        }).join('');
    }

    // --- Dose Toggle (Today) ---
    todayMedsListEl.addEventListener('click', function (e) {
        const slot = e.target.closest('.dose-slot');
        if (!slot) return;
        const medId = slot.dataset.medId;
        const doseIndex = parseInt(slot.dataset.doseIndex);
        const dk = today();
        const currentTaken = getTakenCount(medId, dk);

        if (doseIndex < currentTaken) setTakenCount(medId, dk, doseIndex);
        else setTakenCount(medId, dk, doseIndex + 1);

        renderTodayMeds();
        renderCalendar();
        renderAlerts();
        renderAllMeds();
    });

    // --- Modal: Add/Edit ---
    function openModal(med) {
        editingMedId = med ? med.id : null;
        modalTitle.textContent = med ? 'İlacı Düzenle' : 'Yeni İlaç Ekle';

        medNameInput.value = med ? med.name : '';
        medDosageInput.value = med ? (med.dosage || '') : '';
        medFreqSelect.value = med ? med.frequency : '';
        medNotesInput.value = med ? (med.notes || '') : '';
        medQuantityInput.value = med && med.quantity ? med.quantity : '';
        medUnitSelect.value = med && med.unit ? med.unit : 'tablet';

        // Start date
        if (med && med.startDate) {
            medStartDateInput.value = med.startDate;
        } else {
            medStartDateInput.value = today();
        }

        $$('.color-dot').forEach(dot => {
            dot.classList.toggle('selected', dot.dataset.color === (med ? med.color : '#6C5CE7'));
        });

        toggleWeekdaySelector(med ? med.frequency : '');
        if (med && med.weekdays) {
            $$('input[name="weekday"]').forEach(cb => { cb.checked = med.weekdays.includes(parseInt(cb.value)); });
        } else {
            $$('input[name="weekday"]').forEach(cb => cb.checked = false);
        }

        medModal.style.display = 'flex';
        medNameInput.focus();
    }

    function closeModal() {
        medModal.style.display = 'none';
        editingMedId = null;
        medForm.reset();
    }

    function toggleWeekdaySelector(freq) {
        weeklyDaysGroup.style.display = (freq === '1_weekly' || freq === '2_weekly') ? 'block' : 'none';
    }

    $('#addMedBtn').addEventListener('click', () => openModal(null));
    $('#closeModal').addEventListener('click', closeModal);
    $('#cancelModal').addEventListener('click', closeModal);
    medFreqSelect.addEventListener('change', function () { toggleWeekdaySelector(this.value); });

    colorSelector.addEventListener('click', function (e) {
        const dot = e.target.closest('.color-dot');
        if (!dot) return;
        $$('.color-dot').forEach(d => d.classList.remove('selected'));
        dot.classList.add('selected');
    });

    medForm.addEventListener('submit', function (e) {
        e.preventDefault();
        const name = medNameInput.value.trim();
        const dosage = medDosageInput.value.trim();
        const frequency = medFreqSelect.value;
        const notes = medNotesInput.value.trim();
        const color = $('.color-dot.selected')?.dataset.color || '#6C5CE7';
        const quantity = medQuantityInput.value ? parseInt(medQuantityInput.value) : null;
        const unit = medUnitSelect.value;
        const startDate = medStartDateInput.value || today();

        if (!name || !frequency) return;

        let weekdays = [];
        if (frequency === '1_weekly' || frequency === '2_weekly') {
            weekdays = Array.from($$('input[name="weekday"]:checked')).map(cb => parseInt(cb.value));
            if (weekdays.length === 0) { alert('Lütfen en az bir gün seçin.'); return; }
        }

        if (editingMedId) {
            const med = medications.find(m => m.id === editingMedId);
            if (med) {
                Object.assign(med, { name, dosage, frequency, notes, color, weekdays, quantity, unit, startDate });
            }
        } else {
            medications.push({
                id: generateId(), name, dosage, frequency, notes, color, weekdays,
                quantity, unit, startDate, createdAt: new Date().toISOString()
            });
        }

        saveMedications();
        closeModal();
        renderAll();
    });

    medModal.addEventListener('click', function (e) { if (e.target === medModal) closeModal(); });

    // --- Edit / Delete ---
    window._editMed = function (id) {
        const med = medications.find(m => m.id === id);
        if (med) openModal(med);
    };

    window._deleteMed = function (id) {
        const med = medications.find(m => m.id === id);
        if (!med) return;
        deletingMedId = id;
        deleteMedNameEl.textContent = med.name;
        deleteModal.style.display = 'flex';
    };

    $('#cancelDelete').addEventListener('click', () => { deleteModal.style.display = 'none'; deletingMedId = null; });

    $('#confirmDelete').addEventListener('click', () => {
        if (deletingMedId) {
            medications = medications.filter(m => m.id !== deletingMedId);
            Object.keys(takenLog).forEach(key => { if (key.endsWith('_' + deletingMedId)) delete takenLog[key]; });
            saveMedications();
            saveTakenLog();
        }
        deleteModal.style.display = 'none';
        deletingMedId = null;
        renderAll();
    });

    deleteModal.addEventListener('click', function (e) {
        if (e.target === deleteModal) { deleteModal.style.display = 'none'; deletingMedId = null; }
    });

    // --- Calendar Navigation ---
    $('#prevMonth').addEventListener('click', () => {
        calendarMonth--;
        if (calendarMonth < 0) { calendarMonth = 11; calendarYear--; }
        renderCalendar(); dayDetailEl.style.display = 'none';
    });

    $('#nextMonth').addEventListener('click', () => {
        calendarMonth++;
        if (calendarMonth > 11) { calendarMonth = 0; calendarYear++; }
        renderCalendar(); dayDetailEl.style.display = 'none';
    });

    $('#closeDayDetail').addEventListener('click', () => { dayDetailEl.style.display = 'none'; });

    function renderAll() {
        renderHeaderDate();
        renderAlerts();
        renderTodayMeds();
        renderCalendar();
        renderAllMeds();
    }

    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') {
            if (medModal.style.display === 'flex') closeModal();
            if (deleteModal.style.display === 'flex') { deleteModal.style.display = 'none'; deletingMedId = null; }
        }
    });

    // --- Toast Notification ---
    function showToast(msg, type) {
        const existing = document.querySelector('.toast');
        if (existing) existing.remove();
        const t = document.createElement('div');
        t.className = `toast toast-${type || 'info'}`;
        t.textContent = msg;
        document.body.appendChild(t);
        setTimeout(() => t.remove(), 3000);
    }

    // --- Export Data ---
    $('#exportBtn').addEventListener('click', function () {
        const data = {
            version: 1,
            exportDate: new Date().toISOString(),
            medications: medications,
            takenLog: takenLog
        };
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `ilac-takip-yedek-${dateKey(new Date())}.json`;
        a.click();
        URL.revokeObjectURL(url);
        showToast('✅ Veriler dışa aktarıldı!', 'success');
    });

    // --- Import Data ---
    $('#importBtn').addEventListener('click', function () {
        $('#importFile').click();
    });

    $('#importFile').addEventListener('change', function (e) {
        const file = e.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = function (ev) {
            try {
                const data = JSON.parse(ev.target.result);
                if (!data.medications || !data.takenLog) {
                    showToast('❌ Geçersiz dosya formatı!', 'error');
                    return;
                }

                // Merge: add meds that don't exist by ID
                let newMeds = 0, newLogs = 0;
                data.medications.forEach(importedMed => {
                    if (!medications.find(m => m.id === importedMed.id)) {
                        medications.push(importedMed);
                        newMeds++;
                    }
                });

                // Merge taken logs (keep higher count)
                Object.keys(data.takenLog).forEach(key => {
                    if (!takenLog[key] || data.takenLog[key] > takenLog[key]) {
                        takenLog[key] = data.takenLog[key];
                        newLogs++;
                    }
                });

                saveMedications();
                saveTakenLog();
                renderAll();
                showToast(`✅ İçe aktarıldı! ${newMeds} yeni ilaç, ${newLogs} kayıt eklendi.`, 'success');
            } catch (err) {
                showToast('❌ Dosya okunamadı!', 'error');
            }
        };
        reader.readAsText(file);
        e.target.value = '';
    });

    renderAll();
})();
