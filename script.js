(function() {
    'use strict';

    // ── DOM refs ──
    const taskForm = document.getElementById('taskForm');
    const taskTitle = document.getElementById('taskTitle');
    const taskDesc = document.getElementById('taskDesc');
    const taskDeadline = document.getElementById('taskDeadline');
    const taskList = document.getElementById('taskList');
    const totalTasksEl = document.getElementById('totalTasks');
    const pendingTasksEl = document.getElementById('pendingTasks');
    const overdueTasksEl = document.getElementById('overdueTasks');
    const completedTasksEl = document.getElementById('completedTasks');
    const notifBtn = document.getElementById('notifBtn');
    const filterBtns = document.querySelectorAll('.filter-btn');

    // ── State ──
    let tasks = [];
    let currentFilter = 'all';
    const STORAGE_KEY = 'taskmaster_data';
    let reminderInterval = null;

    // ── Load / Save ──
    function loadTasks() {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
            try {
                tasks = JSON.parse(raw);
                // Ensure each task has a 'lastReminded' property
                tasks.forEach(task => {
                    if (!task.lastReminded) task.lastReminded = {};
                    if (!task.createdAt) task.createdAt = new Date().toISOString();
                });
            } catch (_) {
                tasks = [];
            }
        } else {
            // Seed with a demo task
            const demoDeadline = new Date();
            demoDeadline.setDate(demoDeadline.getDate() + 2);
            demoDeadline.setHours(17, 0, 0, 0);
            tasks = [{
                id: 'demo_' + Date.now(),
                title: 'Submit Q1 Report',
                description: 'Finalize the financial summary and upload to the drive.',
                deadline: demoDeadline.toISOString(),
                status: 'pending', // 'pending', 'overdue', 'completed'
                createdAt: new Date().toISOString(),
                lastReminded: {}
            }];
            saveTasks();
        }
    }

    function saveTasks() {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
    }

    // ── Helpers ──
    function generateId() {
        return 'task_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
    }

    function getTimeRemaining(endTime) {
        const total = Date.parse(endTime) - Date.parse(new Date());
        if (total <= 0) return { total: 0, days: 0, hours: 0, minutes: 0, seconds: 0, isOverdue: true };
        const seconds = Math.floor((total / 1000) % 60);
        const minutes = Math.floor((total / 1000 / 60) % 60);
        const hours = Math.floor((total / (1000 * 60 * 60)) % 24);
        const days = Math.floor(total / (1000 * 60 * 60 * 24));
        return { total, days, hours, minutes, seconds, isOverdue: false };
    }

    function formatTimeRemaining(remaining) {
        if (remaining.isOverdue) return '⏰ Overdue';
        if (remaining.days > 0) {
            return `${remaining.days}d ${remaining.hours}h ${remaining.minutes}m`;
        }
        if (remaining.hours > 0) {
            return `${remaining.hours}h ${remaining.minutes}m ${remaining.seconds}s`;
        }
        return `${remaining.minutes}m ${remaining.seconds}s`;
    }

    function getStatus(task) {
        if (task.status === 'completed') return 'completed';
        const remaining = getTimeRemaining(task.deadline);
        if (remaining.isOverdue) return 'overdue';
        return 'pending';
    }

    function getProgress(task) {
        if (task.status === 'completed') return 100;
        const createdAt = new Date(task.createdAt).getTime();
        const deadline = new Date(task.deadline).getTime();
        const now = Date.now();
        if (now >= deadline) return 100;
        const totalDuration = deadline - createdAt;
        const elapsed = now - createdAt;
        if (totalDuration <= 0) return 0;
        return Math.min(Math.round((elapsed / totalDuration) * 100), 100);
    }

    // ── Notifications ──
    function requestNotificationPermission() {
        if (!('Notification' in window)) {
            alert('This browser does not support desktop notifications.');
            return;
        }
        if (Notification.permission === 'granted') {
            alert('Notifications are already enabled! ✅');
            return;
        }
        if (Notification.permission === 'denied') {
            alert('Notifications are blocked. Please enable them in your browser settings.');
            return;
        }
        Notification.requestPermission().then(permission => {
            if (permission === 'granted') {
                alert('Notifications enabled! You will receive reminders for upcoming tasks. 🔔');
                // Send a test notification
                new Notification('🔔 TaskMaster Reminders Active', {
                    body: 'You will be reminded 24h, 1h, and 30m before each deadline.',
                    icon: '📋'
                });
            } else {
                alert('Notifications disabled. You can enable them later via the browser settings.');
            }
        });
    }

    function sendNotification(task, message) {
        if (!('Notification' in window) || Notification.permission !== 'granted') return;
        try {
            const title = `⏰ Reminder: ${task.title}`;
            const body = `${message} (Due: ${new Date(task.deadline).toLocaleString()})`;
            new Notification(title, { body, icon: '📋' });
        } catch (_) { /* ignore */ }
    }

    // ── Check reminders ──
    function checkReminders() {
        const now = Date.now();
        tasks.forEach(task => {
            if (task.status === 'completed') return;
            const deadline = new Date(task.deadline).getTime();
            const timeLeft = deadline - now;
            if (timeLeft <= 0) return;

            const hoursLeft = timeLeft / (1000 * 60 * 60);
            const lastReminded = task.lastReminded || {};

            // 24 hours reminder
            if (hoursLeft <= 24 && hoursLeft > 23.5 && !lastReminded['24h']) {
                sendNotification(task, '⏳ This task is due in 24 hours!');
                lastReminded['24h'] = true;
            }
            // 1 hour reminder
            if (hoursLeft <= 1 && hoursLeft > 0.9 && !lastReminded['1h']) {
                sendNotification(task, '🚨 This task is due in 1 hour!');
                lastReminded['1h'] = true;
            }
            // 30 minutes reminder
            if (hoursLeft <= 0.5 && hoursLeft > 0.45 && !lastReminded['30m']) {
                sendNotification(task, '🔥 This task is due in 30 minutes!');
                lastReminded['30m'] = true;
            }

            task.lastReminded = lastReminded;
        });
        saveTasks();
    }

    // ── Render tasks ──
    function renderTasks() {
        // Update statuses first
        tasks.forEach(task => {
            if (task.status === 'completed') return;
            const remaining = getTimeRemaining(task.deadline);
            if (remaining.isOverdue) {
                task.status = 'overdue';
            } else {
                task.status = 'pending';
            }
        });

        // Filter
        let filteredTasks = tasks;
        if (currentFilter === 'pending') {
            filteredTasks = tasks.filter(t => t.status === 'pending');
        } else if (currentFilter === 'overdue') {
            filteredTasks = tasks.filter(t => t.status === 'overdue');
        } else if (currentFilter === 'completed') {
            filteredTasks = tasks.filter(t => t.status === 'completed');
        }

        // Sort: Overdue first, then by deadline
        filteredTasks.sort((a, b) => {
            if (a.status === 'overdue' && b.status !== 'overdue') return -1;
            if (b.status === 'overdue' && a.status !== 'overdue') return 1;
            return new Date(a.deadline) - new Date(b.deadline);
        });

        if (filteredTasks.length === 0) {
            taskList.innerHTML = `<div class="empty-state">No tasks here. Time to add one! 🚀</div>`;
            updateStats();
            return;
        }

        let html = '';
        filteredTasks.forEach(task => {
            const status = getStatus(task);
            const remaining = getTimeRemaining(task.deadline);
            const progress = getProgress(task);
            const timeStr = formatTimeRemaining(remaining);
            const statusLabel = status.charAt(0).toUpperCase() + status.slice(1);

            html += `
                    <div class="task-card ${status}" data-id="${task.id}">
                        <div class="task-progress">
                            <div class="progress-fill" style="width: ${progress}%;"></div>
                        </div>
                        <div class="task-top">
                            <span class="task-title">${escapeHtml(task.title)}</span>
                            <span class="task-status ${status}">${statusLabel}</span>
                        </div>
                        ${task.description ? `<div class="task-desc">${escapeHtml(task.description)}</div>` : ''}
                        <div class="task-meta">
                            <div class="task-countdown ${status}">⏳ ${timeStr}</div>
                            <div style="font-size:12px; color:#5A6A8A;">
                                Due: ${new Date(task.deadline).toLocaleDateString()} ${new Date(task.deadline).toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'})}
                            </div>
                            <div class="task-actions">
                                ${status !== 'completed' ? `<button class="complete-btn" data-id="${task.id}" title="Mark as completed">✅</button>` : ''}
                                <button class="delete-btn" data-id="${task.id}" title="Delete task">🗑️</button>
                            </div>
                        </div>
                    </div>
                `;
        });
        taskList.innerHTML = html;

        // Attach event listeners
        document.querySelectorAll('.complete-btn').forEach(btn => {
            btn.addEventListener('click', function(e) {
                e.stopPropagation();
                const id = this.dataset.id;
                completeTask(id);
            });
        });
        document.querySelectorAll('.delete-btn').forEach(btn => {
            btn.addEventListener('click', function(e) {
                e.stopPropagation();
                const id = this.dataset.id;
                deleteTask(id);
            });
        });

        updateStats();
        saveTasks();
    }

    // ── Update stats ──
    function updateStats() {
        const total = tasks.length;
        const pending = tasks.filter(t => t.status === 'pending').length;
        const overdue = tasks.filter(t => t.status === 'overdue').length;
        const completed = tasks.filter(t => t.status === 'completed').length;

        totalTasksEl.textContent = total;
        pendingTasksEl.textContent = pending;
        overdueTasksEl.textContent = overdue;
        completedTasksEl.textContent = completed;
    }

    // ── CRUD operations ──
    function addTask(title, description, deadline) {
        const newTask = {
            id: generateId(),
            title: title.trim(),
            description: description.trim(),
            deadline: deadline,
            status: 'pending',
            createdAt: new Date().toISOString(),
            lastReminded: {}
        };
        tasks.push(newTask);
        renderTasks();
        // Reset the last reminded status for the new task (it's empty anyway)
    }

    function deleteTask(id) {
        if (!confirm('Delete this task?')) return;
        tasks = tasks.filter(t => t.id !== id);
        renderTasks();
    }

    function completeTask(id) {
        const task = tasks.find(t => t.id === id);
        if (task) {
            task.status = 'completed';
            // Clear reminders
            task.lastReminded = {};
            renderTasks();
        }
    }

    // ── Form handler ──
    taskForm.addEventListener('submit', function(e) {
        e.preventDefault();
        const title = taskTitle.value.trim();
        const deadline = taskDeadline.value;
        const description = taskDesc.value.trim();

        if (!title) {
            alert('Please enter a task title.');
            return;
        }
        if (!deadline) {
            alert('Please set a deadline.');
            return;
        }

        // Ensure deadline is in the future
        const now = new Date();
        const deadlineDate = new Date(deadline);
        if (deadlineDate <= now) {
            alert('Deadline must be in the future.');
            return;
        }

        addTask(title, description, deadline);
        taskForm.reset();
        taskTitle.focus();
    });

    // ── Filter buttons ──
    filterBtns.forEach(btn => {
        btn.addEventListener('click', function() {
            filterBtns.forEach(b => b.classList.remove('active'));
            this.classList.add('active');
            currentFilter = this.dataset.filter;
            renderTasks();
        });
    });

    // ── Notification button ──
    notifBtn.addEventListener('click', requestNotificationPermission);

    // ── Escape HTML ──
    function escapeHtml(str) {
        const div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
    }

    // ── Set default deadline (24 hours from now) ──
    function setDefaultDeadline() {
        const now = new Date();
        now.setHours(now.getHours() + 24);
        const iso = now.toISOString();
        taskDeadline.value = iso.slice(0, 16);
    }

    // ── Init ──
    function init() {
        loadTasks();
        setDefaultDeadline();
        renderTasks();

        // Request notification permission on load (silently)
        if ('Notification' in window && Notification.permission === 'default') {
            Notification.requestPermission();
        }

        // Start the reminder checker (every 15 seconds)
        reminderInterval = setInterval(() => {
            checkReminders();
            // Re-render to update countdowns in real-time
            // We only need to update the countdowns, not re-render the whole list
            // But for simplicity, we can re-render every 10 seconds to keep times fresh
            renderTasks();
        }, 10000);

        // Also check on focus
        document.addEventListener('visibilitychange', () => {
            if (!document.hidden) {
                renderTasks();
            }
        });

        // Cleanup on page unload
        window.addEventListener('beforeunload', function() {
            if (reminderInterval) {
                clearInterval(reminderInterval);
            }
            saveTasks();
        });

        // Click on task card to focus the input (UX improvement)
        // (Optional)
    }

    init();

})();