import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Home,
  BookOpen,
  CheckCircle2,
  Calendar as CalendarIcon,
  Film,
  Feather,
  Settings as SettingsIcon,
  Search,
  Plus,
  Trash2,
  Edit3,
  Clock,
  ChevronLeft,
  ChevronRight,
  Star,
  Flame,
  Award,
  Folder,
  FolderPlus,
  FileText,
  ListChecks,
  ArrowUp,
  ArrowDown,
  Download,
  Upload,
  Moon,
  Sun,
  Monitor,
  X,
  Check,
  Sparkles,
  MoreHorizontal,
  Bold,
  Italic,
  Underline,
  List,
  ListOrdered,
  Heading2,
  AlertCircle,
  ExternalLink,
  SlidersHorizontal,
  User,
  Database,
  RefreshCw,
} from 'lucide-react';

// ============================================================================
// 1. PERSISTENCE LAYER (IndexedDB with LocalStorage fallback)
// ============================================================================
const DB_NAME = 'MaFoPersonalLifeDB';
const DB_VERSION = 1;
const STORE_NAME = 'mafo_state';
const STATE_KEY = 'root_data';

const defaultAppData = {
  profile: {
    name: '',
    createdAt: null,
  },
  preferences: {
    theme: 'dark', // 'dark' | 'light' | 'system'
    dailyStudyTargetMinutes: 120,
  },
  subjects: [],
  studySessions: [],
  habits: [],
  habitLogs: {}, // { [habitId]: { 'YYYY-MM-DD': true } }
  plans: [],
  movies: [],
  stories: [],
  chapters: [],
  lessons: [],
  customSections: [],
  customEntries: [],
};

const StorageAdapter = {
  async openDB() {
    if (typeof window === 'undefined' || !window.indexedDB) return null;
    return new Promise((resolve) => {
      try {
        const request = window.indexedDB.open(DB_NAME, DB_VERSION);
        request.onupgradeneeded = (event) => {
          const db = event.target.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME);
          }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  },

  async loadState() {
    try {
      const db = await this.openDB();
      if (db) {
        const data = await new Promise((resolve) => {
          const tx = db.transaction(STORE_NAME, 'readonly');
          const store = tx.objectStore(STORE_NAME);
          const req = store.get(STATE_KEY);
          req.onsuccess = () => resolve(req.result || null);
          req.onerror = () => resolve(null);
        });
        if (data) return { ...defaultAppData, ...data };
      }
      const fallback = window.localStorage.getItem('mafo_backup_state');
      if (fallback) return { ...defaultAppData, ...JSON.parse(fallback) };
    } catch (err) {
      console.error('Failed to load MaFo state:', err);
    }
    return { ...defaultAppData };
  },

  async saveState(state) {
    try {
      const db = await this.openDB();
      if (db) {
        await new Promise((resolve, reject) => {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          const store = tx.objectStore(STORE_NAME);
          const req = store.put(state, STATE_KEY);
          req.onsuccess = () => resolve(true);
          req.onerror = () => reject(req.error);
        });
      }
      try {
        window.localStorage.setItem('mafo_backup_state', JSON.stringify(state));
      } catch {
        // Ignore quota errors on localStorage when large posters exist in IndexedDB
      }
    } catch (err) {
      console.error('Failed to save MaFo state:', err);
    }
  },

  async clearAll() {
    try {
      const db = await this.openDB();
      if (db) {
        await new Promise((resolve) => {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          const store = tx.objectStore(STORE_NAME);
          const req = store.clear();
          req.onsuccess = () => resolve(true);
          req.onerror = () => resolve(false);
        });
      }
      window.localStorage.removeItem('mafo_backup_state');
    } catch (err) {
      console.error('Failed to clear MaFo state:', err);
    }
  },
};

// ============================================================================
// 2. INDIAN STANDARD TIME (IST) & DATE HELPERS
// ============================================================================
function getISTParts(date = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const map = {};
  parts.forEach((p) => {
    map[p.type] = p.value;
  });
  const hour24 = parseInt(map.hour === '24' ? '0' : map.hour, 10);
  const minute = map.minute;
  const second = map.second;
  const isoDate = `${map.year}-${map.month}-${map.day}`;

  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  const ampm = hour24 >= 12 ? 'PM' : 'AM';
  const time12 = `${String(hour12).padStart(2, '0')}:${minute}:${second} ${ampm}`;
  const time12Short = `${String(hour12).padStart(2, '0')}:${minute} ${ampm}`;

  let greeting = 'Good night';
  if (hour24 >= 5 && hour24 <= 11) greeting = 'Good morning';
  else if (hour24 >= 12 && hour24 <= 15) greeting = 'Good afternoon';
  else if (hour24 >= 16 && hour24 <= 20) greeting = 'Good evening';
  else greeting = 'Good night';

  const readableDate = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);

  return {
    isoDate,
    hour24,
    time12,
    time12Short,
    greeting,
    readableDate,
  };
}

function generateId(prefix = 'id') {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function formatMinutes(mins) {
  const m = Math.max(0, Math.round(mins || 0));
  const h = Math.floor(m / 60);
  const rem = m % 60;
  if (h === 0) return `${rem}m`;
  if (rem === 0) return `${h}h`;
  return `${h}h ${rem}m`;
}

function formatReadableDate(isoStr) {
  if (!isoStr) return '';
  const [y, m, d] = isoStr.split('-').map(Number);
  if (!y || !m || !d) return isoStr;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(dt);
}

function addDaysISO(isoStr, deltaDays) {
  const [y, m, d] = isoStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function getMondayOfWeekISO(isoStr) {
  const [y, m, d] = isoStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = dt.getUTCDay(); // 0 Sun .. 6 Sat
  const diff = day === 0 ? -6 : 1 - day;
  dt.setUTCDate(dt.getUTCDate() + diff);
  return dt.toISOString().slice(0, 10);
}

function isHabitScheduledOnDate(habit, isoDate) {
  if (!habit) return false;
  if (habit.startDate && isoDate < habit.startDate) return false;
  const [y, m, d] = isoDate.split('-').map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 Sun..6 Sat
  if (habit.frequency === 'weekdays') {
    const days = habit.selectedDays || [1, 2, 3, 4, 5];
    return days.includes(weekday);
  }
  if (habit.frequency === 'custom') {
    const days = habit.selectedDays || [0, 1, 2, 3, 4, 5, 6];
    return days.includes(weekday);
  }
  return true; // 'daily'
}

function calculateHabitStreaks(habit, logsForHabit = {}, todayISO) {
  const completedDates = Object.keys(logsForHabit)
    .filter((d) => logsForHabit[d])
    .sort();

  if (completedDates.length === 0) return { current: 0, longest: 0 };

  // Longest streak across scheduled days
  let longest = 0;
  let running = 0;
  const firstDate = habit.startDate || completedDates[0];
  let cursor = firstDate <= completedDates[0] ? firstDate : completedDates[0];
  let guard = 0;
  while (cursor <= todayISO && guard < 3650) {
    if (isHabitScheduledOnDate(habit, cursor)) {
      if (logsForHabit[cursor]) {
        running += 1;
        if (running > longest) longest = running;
      } else if (cursor !== todayISO) {
        running = 0;
      }
    }
    cursor = addDaysISO(cursor, 1);
    guard += 1;
  }

  // Current streak walking backwards from today
  let current = 0;
  let backCursor = todayISO;
  guard = 0;
  while (guard < 3650) {
    if (habit.startDate && backCursor < habit.startDate) break;
    if (isHabitScheduledOnDate(habit, backCursor)) {
      if (logsForHabit[backCursor]) {
        current += 1;
      } else if (backCursor === todayISO) {
        // Today not yet completed doesn't break yesterday's active streak
      } else {
        break;
      }
    }
    backCursor = addDaysISO(backCursor, -1);
    guard += 1;
  }

  return { current, longest: Math.max(longest, current) };
}

// ============================================================================
// 3. REUSABLE UI PRIMITIVES (Modals, Confirm Dialog, Empty States, Brand Logo)
// ============================================================================
function MaFoLogo({ size = 'md' }) {
  const dim = size === 'lg' ? 'w-11 h-11 text-xl' : 'w-8 h-8 text-base';
  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div
        className={`${dim} rounded-xl mafo-btn-primary font-bold flex items-center justify-center`}
      >
        M
      </div>
      <span
        className={`font-bold tracking-tight ${
          size === 'lg' ? 'text-2xl' : 'text-lg'
        } text-[var(--text-primary)]`}
      >
        MaFo
      </span>
    </div>
  );
}

function Modal({ isOpen, onClose, title, children, maxWidth = 'max-w-lg' }) {
  useEffect(() => {
    if (!isOpen) return;
    const handleEsc = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-md p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className={`w-full ${maxWidth} bg-[var(--bg-card)] text-[var(--text-primary)] border border-[var(--border-color)] rounded-t-2xl sm:rounded-2xl shadow-2xl max-h-[90vh] flex flex-col overflow-hidden mafo-enter`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--border-color)]">
          <h3 className="text-base sm:text-lg font-semibold tracking-tight">{title}</h3>
          <button
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto space-y-4">{children}</div>
      </div>
    </div>
  );
}

function ConfirmDialog({ isOpen, title, message, confirmLabel = 'Delete', onConfirm, onCancel }) {
  if (!isOpen) return null;
  return (
    <Modal isOpen={isOpen} onClose={onCancel} title={title} maxWidth="max-w-md">
      <p className="text-sm text-[var(--text-secondary)] leading-relaxed">{message}</p>
      <div className="flex items-center justify-end gap-3 pt-3">
        <button
          onClick={onCancel}
          className="px-4 py-2.5 rounded-xl text-sm font-medium border border-[var(--border-color)] hover:bg-[var(--bg-subtle)] transition-colors"
        >
          Cancel
        </button>
        <button
          onClick={onConfirm}
          className="px-4 py-2.5 rounded-xl text-sm font-medium bg-red-600 hover:bg-red-700 text-white transition-colors"
        >
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

function EmptyState({ icon: Icon, title, description, actionLabel, onAction }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-12 px-6 rounded-2xl border border-dashed border-[var(--border-color)] bg-[var(--bg-card)]/60 mafo-enter">
      <div className="w-12 h-12 rounded-2xl bg-[var(--accent-light)] text-[var(--accent)] flex items-center justify-center mb-4 border border-emerald-500/20">
        <Icon className="w-6 h-6" />
      </div>
      <h4 className="text-base font-semibold text-[var(--text-primary)] mb-1">{title}</h4>
      <p className="text-sm text-[var(--text-secondary)] max-w-sm mb-5">{description}</p>
      {actionLabel && onAction && (
        <button
          onClick={onAction}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl mafo-btn-primary text-sm font-medium"
        >
          <Plus className="w-4 h-4" />
          {actionLabel}
        </button>
      )}
    </div>
  );
}

// ============================================================================
// 4. ONBOARDING SCREEN
// ============================================================================
function OnboardingScreen({ onComplete }) {
  const [nameInput, setNameInput] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = (e) => {
    e.preventDefault();
    const trimmed = nameInput.trim();
    if (!trimmed) {
      setError('Please enter your name to personalize MaFo.');
      return;
    }
    onComplete(trimmed);
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-[var(--bg-main)] text-[var(--text-primary)] relative overflow-hidden">
      <div
        className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[560px] h-[360px] rounded-full blur-3xl mafo-pulse-slow"
        style={{ background: 'radial-gradient(circle, rgba(16, 185, 129, 0.22) 0%, transparent 70%)' }}
      />
      <div className="relative w-full max-w-md bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl p-6 sm:p-8 mafo-card space-y-6 mafo-enter">
        <div className="flex flex-col items-center text-center space-y-3">
          <MaFoLogo size="lg" />
          <div className="space-y-1.5 pt-2">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Welcome to MaFo</h1>
            <p className="text-sm sm:text-base text-[var(--text-secondary)]">
              Your personal space to plan, track, create and grow.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-[var(--text-primary)]">
              What should we call you?
            </label>
            <input
              type="text"
              value={nameInput}
              onChange={(e) => {
                setNameInput(e.target.value);
                if (error) setError('');
              }}
              placeholder="e.g., Sasikumar"
              autoFocus
              className="w-full px-4 py-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-base focus:outline-none focus:border-[var(--accent)] transition-colors"
            />
            {error && <p className="text-xs text-red-500">{error}</p>}
          </div>

          <button
            type="submit"
            className="w-full py-3 px-5 rounded-xl mafo-btn-primary font-semibold text-sm sm:text-base"
          >
            Let's Get Started
          </button>
        </form>

        <p className="text-xs text-center text-[var(--text-secondary)]">
          Private & offline-first. Your life data stays stored directly in your browser.
        </p>
      </div>
    </div>
  );
}

// ============================================================================
// 5. MAIN DASHBOARD
// ============================================================================
function DashboardView({
  data,
  istNow,
  onNavigate,
  onTogglePlanComplete,
  onDeletePlan,
  onToggleHabitToday,
  onQuickAction,
}) {
  const todayISO = istNow.isoDate;

  // Today's Tasks (Plans scheduled for today)
  const todaysTasks = useMemo(
    () =>
      data.plans
        .filter((p) => p.dueDate === todayISO || p.startDate === todayISO)
        .sort((a, b) => (a.startTime || '23:59').localeCompare(b.startTime || '23:59')),
    [data.plans, todayISO]
  );
  const completedTodayTasks = todaysTasks.filter((t) => t.status === 'Completed').length;

  // Today's Habits
  const todaysHabits = useMemo(
    () => data.habits.filter((h) => isHabitScheduledOnDate(h, todayISO)),
    [data.habits, todayISO]
  );
  const completedHabitsCount = todaysHabits.filter(
    (h) => data.habitLogs?.[h.id]?.[todayISO]
  ).length;
  const habitPct =
    todaysHabits.length > 0 ? Math.round((completedHabitsCount / todaysHabits.length) * 100) : 0;

  // Study Progress
  const todayStudyMins = useMemo(
    () =>
      data.studySessions
        .filter((s) => s.date === todayISO)
        .reduce((acc, s) => acc + (Number(s.durationMinutes) || 0), 0),
    [data.studySessions, todayISO]
  );
  const dailyTarget = data.preferences?.dailyStudyTargetMinutes || 120;
  const remainingStudyMins = Math.max(0, dailyTarget - todayStudyMins);
  const studyPct = Math.min(100, Math.round((todayStudyMins / dailyTarget) * 100));

  const weekStartISO = getMondayOfWeekISO(todayISO);
  const weeklyStudyMins = useMemo(
    () =>
      data.studySessions
        .filter((s) => s.date >= weekStartISO && s.date <= todayISO)
        .reduce((acc, s) => acc + (Number(s.durationMinutes) || 0), 0),
    [data.studySessions, weekStartISO, todayISO]
  );

  // Upcoming Plans
  const upcomingPlans = useMemo(
    () =>
      data.plans
        .filter((p) => p.status !== 'Completed' && (p.dueDate >= todayISO || p.startDate >= todayISO))
        .sort((a, b) => (a.dueDate || a.startDate).localeCompare(b.dueDate || b.startDate))
        .slice(0, 5),
    [data.plans, todayISO]
  );

  const priorityBadge = (priority) => {
    switch (priority) {
      case 'High':
        return 'bg-rose-500/15 text-rose-400 border border-rose-500/25';
      case 'Medium':
        return 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/25';
      default:
        return 'bg-[var(--bg-subtle)] text-[var(--text-secondary)] border border-[var(--border-color)]';
    }
  };

  return (
    <div className="space-y-6">
      {/* A. Today's Overview Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <button
          onClick={() => onNavigate('studies')}
          className="text-left p-4 sm:p-5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] hover:border-[var(--accent)] transition-all mafo-card group"
        >
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-medium text-[var(--text-secondary)]">Study Progress</span>
            <BookOpen className="w-4 h-4 text-[var(--accent)]" />
          </div>
          <div className="text-xl sm:text-2xl font-bold tracking-tight">
            {formatMinutes(todayStudyMins)}
          </div>
          <div className="text-xs text-[var(--text-secondary)] mt-0.5">
            of {formatMinutes(dailyTarget)} goal
          </div>
          <div className="w-full h-1.5 bg-[var(--bg-subtle)] rounded-full mt-3 overflow-hidden">
            <div
              className="h-full bg-[var(--accent)] rounded-full transition-all duration-300"
              style={{ width: `${studyPct}%` }}
            />
          </div>
        </button>

        <button
          onClick={() => onNavigate('habits')}
          className="text-left p-4 sm:p-5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] hover:border-[var(--accent)] transition-all mafo-card"
        >
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-medium text-[var(--text-secondary)]">Habits Done</span>
            <CheckCircle2 className="w-4 h-4 text-[var(--accent)]" />
          </div>
          <div className="text-xl sm:text-2xl font-bold tracking-tight">
            {completedHabitsCount}/{todaysHabits.length}
          </div>
          <div className="text-xs text-[var(--text-secondary)] mt-0.5">{habitPct}% completed</div>
          <div className="w-full h-1.5 bg-[var(--bg-subtle)] rounded-full mt-3 overflow-hidden">
            <div
              className="h-full bg-[var(--accent)] rounded-full transition-all duration-300"
              style={{ width: `${habitPct}%` }}
            />
          </div>
        </button>

        <button
          onClick={() => onNavigate('plans')}
          className="text-left p-4 sm:p-5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] hover:border-[var(--accent)] transition-all mafo-card"
        >
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-medium text-[var(--text-secondary)]">Today's Tasks</span>
            <ListChecks className="w-4 h-4 text-[var(--accent)]" />
          </div>
          <div className="text-xl sm:text-2xl font-bold tracking-tight">
            {completedTodayTasks}/{todaysTasks.length}
          </div>
          <div className="text-xs text-[var(--text-secondary)] mt-0.5">
            {todaysTasks.length - completedTodayTasks} remaining
          </div>
          <div className="w-full h-1.5 bg-[var(--bg-subtle)] rounded-full mt-3 overflow-hidden">
            <div
              className="h-full bg-[var(--accent)] rounded-full transition-all duration-300"
              style={{
                width: `${
                  todaysTasks.length > 0
                    ? Math.round((completedTodayTasks / todaysTasks.length) * 100)
                    : 0
                }%`,
              }}
            />
          </div>
        </button>

        <button
          onClick={() => onNavigate('plans')}
          className="text-left p-4 sm:p-5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] hover:border-[var(--accent)] transition-all mafo-card"
        >
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-medium text-[var(--text-secondary)]">Upcoming Plans</span>
            <CalendarIcon className="w-4 h-4 text-[var(--accent)]" />
          </div>
          <div className="text-xl sm:text-2xl font-bold tracking-tight">{upcomingPlans.length}</div>
          <div className="text-xs text-[var(--text-secondary)] mt-0.5">Scheduled ahead</div>
          <div className="w-full h-1.5 bg-[var(--bg-subtle)] rounded-full mt-3 overflow-hidden">
            <div
              className="h-full bg-[var(--accent)] rounded-full transition-all duration-300"
              style={{ width: upcomingPlans.length > 0 ? '65%' : '0%' }}
            />
          </div>
        </button>
      </div>

      {/* F. Quick Actions */}
      <div className="p-4 sm:p-5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] mafo-card">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-[var(--text-secondary)] uppercase tracking-wider">
            Quick Actions
          </h2>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {[
            { id: 'add-task', label: 'Add a Task', icon: Plus },
            { id: 'add-habit', label: 'Add a Habit', icon: CheckCircle2 },
            { id: 'add-study', label: 'Study Session', icon: BookOpen },
            { id: 'add-movie', label: 'Add a Movie', icon: Film },
            { id: 'add-lesson', label: 'Write Lesson', icon: Feather },
            { id: 'add-story', label: 'New Story', icon: Sparkles },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                onClick={() => onQuickAction(item.id)}
                className="flex items-center gap-2.5 p-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] hover:border-[var(--accent)] hover:bg-[var(--accent-light)] text-left transition-all text-xs sm:text-sm font-medium"
              >
                <Icon className="w-4 h-4 text-[var(--accent)] shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main 2-Column Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Columns: Today's Tasks & Habit Overview */}
        <div className="lg:col-span-2 space-y-6">
          {/* B. Today's Tasks */}
          <div className="p-5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] mafo-card">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-lg font-semibold">Today's Tasks</h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Tasks & schedules for {istNow.readableDate}
                </p>
              </div>
              <button
                onClick={() => onQuickAction('add-task')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl mafo-btn-primary text-xs font-medium"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Task
              </button>
            </div>

            {todaysTasks.length === 0 ? (
              <div className="text-center py-8 border border-dashed border-[var(--border-color)] rounded-xl">
                <p className="text-sm text-[var(--text-secondary)]">No tasks scheduled for today.</p>
                <button
                  onClick={() => onQuickAction('add-task')}
                  className="mt-2 text-xs font-medium text-[var(--accent)] hover:underline"
                >
                  + Schedule a task for today
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                {todaysTasks.map((task) => {
                  const done = task.status === 'Completed';
                  return (
                    <div
                      key={task.id}
                      className="flex items-start justify-between gap-3 p-3.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)]"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <button
                          onClick={() => onTogglePlanComplete(task.id)}
                          className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                            done
                              ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                              : 'border-[var(--border-color)] hover:border-[var(--accent)]'
                          }`}
                        >
                          {done && <Check className="w-3.5 h-3.5" />}
                        </button>
                        <div className="min-w-0">
                          <div
                            className={`text-sm font-medium truncate ${
                              done ? 'line-through text-[var(--text-secondary)]' : ''
                            }`}
                          >
                            {task.title}
                          </div>
                          {task.description && (
                            <p className="text-xs text-[var(--text-secondary)] line-clamp-1 mt-0.5">
                              {task.description}
                            </p>
                          )}
                          <div className="flex flex-wrap items-center gap-2 mt-1.5">
                            <span
                              className={`text-[11px] px-2 py-0.5 rounded-md font-medium ${priorityBadge(
                                task.priority
                              )}`}
                            >
                              {task.priority}
                            </span>
                            {task.startTime && (
                              <span className="text-[11px] text-[var(--text-secondary)] flex items-center gap-1">
                                <Clock className="w-3 h-3" />
                                {task.startTime}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => onNavigate('plans')}
                          title="Edit in Plans"
                          className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => onDeletePlan(task.id)}
                          title="Delete task"
                          className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-red-500 hover:bg-[var(--bg-subtle)]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* C. Habit Overview */}
          <div className="p-5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] mafo-card">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-lg font-semibold">Today's Habits</h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  {completedHabitsCount} of {todaysHabits.length} completed ({habitPct}%)
                </p>
              </div>
              <button
                onClick={() => onNavigate('habits')}
                className="text-xs font-medium text-[var(--accent)] hover:underline"
              >
                View All Habits
              </button>
            </div>

            {todaysHabits.length === 0 ? (
              <div className="text-center py-8 border border-dashed border-[var(--border-color)] rounded-xl">
                <p className="text-sm text-[var(--text-secondary)]">No active habits for today.</p>
                <button
                  onClick={() => onQuickAction('add-habit')}
                  className="mt-2 text-xs font-medium text-[var(--accent)] hover:underline"
                >
                  + Create your first daily habit
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {todaysHabits.map((habit) => {
                  const isDone = Boolean(data.habitLogs?.[habit.id]?.[todayISO]);
                  return (
                    <button
                      key={habit.id}
                      onClick={() => onToggleHabitToday(habit.id)}
                      className={`flex items-center justify-between p-3.5 rounded-xl border text-left transition-all ${
                        isDone
                          ? 'bg-[var(--accent-light)] border-[var(--accent)]/40'
                          : 'bg-[var(--bg-main)] border-[var(--border-color)] hover:border-[var(--accent)]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="text-base">{habit.icon || '✨'}</span>
                        <span
                          className={`text-sm font-medium truncate ${
                            isDone ? 'line-through text-[var(--text-secondary)]' : ''
                          }`}
                        >
                          {habit.name}
                        </span>
                      </div>
                      <div
                        className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 border ${
                          isDone
                            ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                            : 'border-[var(--border-color)]'
                        }`}
                      >
                        {isDone && <Check className="w-3 h-3" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Study Progress & Upcoming Plans */}
        <div className="space-y-6">
          {/* D. Study Progress */}
          <div className="p-5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] mafo-card space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">Study Progress</h2>
              <button
                onClick={() => onNavigate('studies')}
                className="text-xs font-medium text-[var(--accent)] hover:underline"
              >
                Open Tracker
              </button>
            </div>

            <div className="space-y-3">
              <div className="flex justify-between text-sm">
                <span className="text-[var(--text-secondary)]">Today's Target</span>
                <span className="font-semibold">{formatMinutes(dailyTarget)}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-[var(--text-secondary)]">Completed Today</span>
                <span className="font-semibold text-[var(--accent)]">
                  {formatMinutes(todayStudyMins)}
                </span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-[var(--text-secondary)]">Remaining Today</span>
                <span className="font-semibold">{formatMinutes(remainingStudyMins)}</span>
              </div>
              <div className="w-full h-2 bg-[var(--bg-subtle)] rounded-full overflow-hidden">
                <div
                  className="h-full bg-[var(--accent)] rounded-full transition-all duration-300"
                  style={{ width: `${studyPct}%` }}
                />
              </div>
              <div className="pt-2 border-t border-[var(--border-color)] flex justify-between text-xs text-[var(--text-secondary)]">
                <span>This Week's Focus</span>
                <span className="font-semibold text-[var(--text-primary)]">
                  {formatMinutes(weeklyStudyMins)}
                </span>
              </div>
            </div>
          </div>

          {/* E. Upcoming Plans */}
          <div className="p-5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] mafo-card space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold">Upcoming Plans</h2>
              <button
                onClick={() => onNavigate('plans')}
                className="text-xs font-medium text-[var(--accent)] hover:underline"
              >
                Calendar
              </button>
            </div>

            {upcomingPlans.length === 0 ? (
              <p className="text-sm text-[var(--text-secondary)] py-4 text-center">
                No upcoming deadlines scheduled.
              </p>
            ) : (
              <div className="space-y-3">
                {upcomingPlans.map((plan) => (
                  <div
                    key={plan.id}
                    className="p-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium truncate">{plan.title}</div>
                      <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                        {formatReadableDate(plan.dueDate || plan.startDate)} • {plan.category}
                      </div>
                    </div>
                    <span
                      className={`text-[10px] px-2 py-0.5 rounded-md font-medium shrink-0 ${priorityBadge(
                        plan.priority
                      )}`}
                    >
                      {plan.priority}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 6. STUDY TRACKER ("Studies")
// ============================================================================
function StudiesView({
  data,
  todayISO,
  onSaveSubject,
  onDeleteSubject,
  onSaveSession,
  onDeleteSession,
  externalTrigger,
  onClearTrigger,
}) {
  const [subjectModalOpen, setSubjectModalOpen] = useState(false);
  const [editingSubject, setEditingSubject] = useState(null);
  const [subjectForm, setSubjectForm] = useState({
    name: '',
    description: '',
    targetDate: '',
    targetHours: 20,
    topicsCovered: '',
    notes: '',
  });

  const [sessionModalOpen, setSessionModalOpen] = useState(false);
  const [editingSession, setEditingSession] = useState(null);
  const [sessionForm, setSessionForm] = useState({
    subjectId: '',
    topic: '',
    date: todayISO,
    startTime: '09:00',
    durationMinutes: 60,
    notes: '',
  });

  const [confirmDelete, setConfirmDelete] = useState(null);

  useEffect(() => {
    if (externalTrigger === 'add-study') {
      openNewSessionModal();
      onClearTrigger();
    }
  }, [externalTrigger]);

  const openNewSubjectModal = () => {
    setEditingSubject(null);
    setSubjectForm({
      name: '',
      description: '',
      targetDate: '',
      targetHours: 20,
      topicsCovered: '',
      notes: '',
    });
    setSubjectModalOpen(true);
  };

  const openEditSubjectModal = (sub) => {
    setEditingSubject(sub);
    setSubjectForm({
      name: sub.name,
      description: sub.description || '',
      targetDate: sub.targetDate || '',
      targetHours: sub.targetHours || 20,
      topicsCovered: sub.topicsCovered || '',
      notes: sub.notes || '',
    });
    setSubjectModalOpen(true);
  };

  const handleSubjectSubmit = (e) => {
    e.preventDefault();
    if (!subjectForm.name.trim()) return;
    onSaveSubject({
      id: editingSubject ? editingSubject.id : generateId('sub'),
      name: subjectForm.name.trim(),
      description: subjectForm.description.trim(),
      targetDate: subjectForm.targetDate,
      targetHours: Math.max(1, Number(subjectForm.targetHours) || 1),
      topicsCovered: subjectForm.topicsCovered.trim(),
      notes: subjectForm.notes.trim(),
      createdAt: editingSubject ? editingSubject.createdAt : todayISO,
    });
    setSubjectModalOpen(false);
  };

  const openNewSessionModal = (preselectedSubjectId = '') => {
    setEditingSession(null);
    setSessionForm({
      subjectId: preselectedSubjectId || (data.subjects[0]?.id ?? ''),
      topic: '',
      date: todayISO,
      startTime: '09:00',
      durationMinutes: 60,
      notes: '',
    });
    setSessionModalOpen(true);
  };

  const openEditSessionModal = (sess) => {
    setEditingSession(sess);
    setSessionForm({
      subjectId: sess.subjectId,
      topic: sess.topic,
      date: sess.date,
      startTime: sess.startTime || '09:00',
      durationMinutes: sess.durationMinutes || 60,
      notes: sess.notes || '',
    });
    setSessionModalOpen(true);
  };

  const handleSessionSubmit = (e) => {
    e.preventDefault();
    if (!sessionForm.topic.trim() || !sessionForm.subjectId) return;
    onSaveSession({
      id: editingSession ? editingSession.id : generateId('sess'),
      subjectId: sessionForm.subjectId,
      topic: sessionForm.topic.trim(),
      date: sessionForm.date || todayISO,
      startTime: sessionForm.startTime,
      durationMinutes: Math.max(5, Number(sessionForm.durationMinutes) || 30),
      notes: sessionForm.notes.trim(),
    });
    setSessionModalOpen(false);
  };

  // Calculations
  const subjectStats = useMemo(() => {
    return data.subjects.map((sub) => {
      const mins = data.studySessions
        .filter((s) => s.subjectId === sub.id)
        .reduce((acc, s) => acc + (Number(s.durationMinutes) || 0), 0);
      const completedHours = +(mins / 60).toFixed(2);
      const targetHours = Number(sub.targetHours) || 1;
      const pct = Math.min(100, Math.round((completedHours / targetHours) * 100));
      return { ...sub, completedMinutes: mins, completedHours, pct };
    });
  }, [data.subjects, data.studySessions]);

  const dailyMins = useMemo(
    () =>
      data.studySessions
        .filter((s) => s.date === todayISO)
        .reduce((acc, s) => acc + (Number(s.durationMinutes) || 0), 0),
    [data.studySessions, todayISO]
  );

  const weekStart = getMondayOfWeekISO(todayISO);
  const weeklyMins = useMemo(
    () =>
      data.studySessions
        .filter((s) => s.date >= weekStart && s.date <= todayISO)
        .reduce((acc, s) => acc + (Number(s.durationMinutes) || 0), 0),
    [data.studySessions, weekStart, todayISO]
  );

  const monthPrefix = todayISO.slice(0, 7);
  const monthlyMins = useMemo(
    () =>
      data.studySessions
        .filter((s) => s.date.startsWith(monthPrefix))
        .reduce((acc, s) => acc + (Number(s.durationMinutes) || 0), 0),
    [data.studySessions, monthPrefix]
  );

  const totalTargetHours = subjectStats.reduce((acc, s) => acc + s.targetHours, 0);
  const totalCompletedHours = subjectStats.reduce((acc, s) => acc + s.completedHours, 0);
  const overallPct =
    totalTargetHours > 0 ? Math.min(100, Math.round((totalCompletedHours / totalTargetHours) * 100)) : 0;

  // Last 7 days bar chart data
  const last7DaysChart = useMemo(() => {
    const arr = [];
    for (let i = 6; i >= 0; i--) {
      const dISO = addDaysISO(todayISO, -i);
      const mins = data.studySessions
        .filter((s) => s.date === dISO)
        .reduce((acc, s) => acc + (Number(s.durationMinutes) || 0), 0);
      arr.push({
        date: dISO,
        label: dISO.slice(5),
        hours: +(mins / 60).toFixed(1),
      });
    }
    return arr;
  }, [data.studySessions, todayISO]);

  const maxChartHours = Math.max(2, ...last7DaysChart.map((d) => d.hours));

  const sortedSessions = useMemo(
    () => [...data.studySessions].sort((a, b) => b.date.localeCompare(a.date)),
    [data.studySessions]
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Studies</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Track subjects, study sessions, and cumulative learning hours.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={openNewSubjectModal}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] hover:border-[var(--accent)] text-sm font-medium transition-colors"
          >
            <Plus className="w-4 h-4 text-[var(--accent)]" />
            New Subject
          </button>
          <button
            onClick={() => openNewSessionModal()}
            disabled={data.subjects.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl mafo-btn-primary text-sm font-medium disabled:opacity-50"
          >
            <Clock className="w-4 h-4" />
            Log Study Session
          </button>
        </div>
      </div>

      {/* Summary Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-4 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] mafo-card">
          <div className="text-xs text-[var(--text-secondary)]">Daily Study</div>
          <div className="text-xl sm:text-2xl font-bold mt-1">{formatMinutes(dailyMins)}</div>
        </div>
        <div className="p-4 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] mafo-card">
          <div className="text-xs text-[var(--text-secondary)]">Weekly Study</div>
          <div className="text-xl sm:text-2xl font-bold mt-1">{formatMinutes(weeklyMins)}</div>
        </div>
        <div className="p-4 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] mafo-card">
          <div className="text-xs text-[var(--text-secondary)]">Monthly Study</div>
          <div className="text-xl sm:text-2xl font-bold mt-1">{formatMinutes(monthlyMins)}</div>
        </div>
        <div className="p-4 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] mafo-card">
          <div className="text-xs text-[var(--text-secondary)]">Overall Syllabus Progress</div>
          <div className="text-xl sm:text-2xl font-bold mt-1 text-[var(--accent)]">{overallPct}%</div>
        </div>
      </div>

      {/* 7-Day Activity Bar Chart */}
      <div className="p-5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] mafo-card">
        <h2 className="text-base font-semibold mb-4">Last 7 Days Study Activity (Hours)</h2>
        <div className="grid grid-cols-7 gap-2 sm:gap-4 items-end h-36 pt-4">
          {last7DaysChart.map((bar) => {
            const hPct = Math.round((bar.hours / maxChartHours) * 100);
            return (
              <div key={bar.date} className="flex flex-col items-center gap-1.5 h-full justify-end">
                <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                  {bar.hours > 0 ? `${bar.hours}h` : '0'}
                </span>
                <div className="w-full max-w-[36px] h-24 bg-[var(--bg-subtle)] rounded-lg flex items-end overflow-hidden border border-[var(--border-color)]">
                  <div
                    className="w-full rounded-t-md transition-all duration-500 ease-out"
                    style={{
                      height: `${hPct}%`,
                      background: 'linear-gradient(180deg, #10B981 0%, #065F46 100%)',
                    }}
                  />
                </div>
                <span className="text-[11px] text-[var(--text-secondary)]">{bar.label}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Subjects Grid */}
      <div className="space-y-3">
        <h2 className="text-lg font-semibold">Subjects & Learning Tracks</h2>
        {subjectStats.length === 0 ? (
          <EmptyState
            icon={BookOpen}
            title="No subjects added yet"
            description="Create a subject like Data Structures, Python, or React to track your study hours and topics."
            actionLabel="Create Your First Subject"
            onAction={openNewSubjectModal}
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {subjectStats.map((sub) => (
              <div
                key={sub.id}
                className="p-5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] mafo-card flex flex-col justify-between space-y-4"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-base font-bold">{sub.name}</h3>
                      {sub.targetDate && (
                        <span className="text-xs text-[var(--text-secondary)]">
                          Target: {formatReadableDate(sub.targetDate)}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => openNewSessionModal(sub.id)}
                        title="Log session for this subject"
                        className="p-1.5 rounded-lg bg-[var(--accent-light)] text-[var(--accent)] hover:opacity-80"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => openEditSubjectModal(sub)}
                        title="Edit subject"
                        className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() =>
                          setConfirmDelete({
                            type: 'subject',
                            id: sub.id,
                            label: sub.name,
                          })
                        }
                        title="Delete subject"
                        className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-red-500 hover:bg-[var(--bg-subtle)]"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  {sub.description && (
                    <p className="text-xs text-[var(--text-secondary)]">{sub.description}</p>
                  )}
                  {sub.topicsCovered && (
                    <div className="text-xs bg-[var(--bg-main)] p-2.5 rounded-xl border border-[var(--border-color)]">
                      <span className="font-semibold">Topics: </span>
                      <span className="text-[var(--text-secondary)]">{sub.topicsCovered}</span>
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs font-medium">
                    <span>
                      {sub.completedHours}h / {sub.targetHours}h completed
                    </span>
                    <span className="text-[var(--accent)]">{sub.pct}%</span>
                  </div>
                  <div className="w-full h-2 bg-[var(--bg-subtle)] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[var(--accent)] rounded-full transition-all duration-300"
                      style={{ width: `${sub.pct}%` }}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Study Sessions Log */}
      <div className="space-y-3">
        <h2 className="text-lg font-semibold">Recent Study Sessions</h2>
        {sortedSessions.length === 0 ? (
          <div className="p-6 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] text-center text-sm text-[var(--text-secondary)]">
            No study sessions recorded yet. Log a session to automatically update your subject progress.
          </div>
        ) : (
          <div className="space-y-2.5">
            {sortedSessions.map((sess) => {
              const subj = data.subjects.find((s) => s.id === sess.subjectId);
              return (
                <div
                  key={sess.id}
                  className="p-4 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold px-2.5 py-0.5 rounded-md bg-[var(--accent-light)] text-[var(--accent)]">
                        {subj ? subj.name : 'Subject'}
                      </span>
                      <span className="text-sm font-semibold">{sess.topic}</span>
                    </div>
                    <div className="text-xs text-[var(--text-secondary)]">
                      {formatReadableDate(sess.date)} • {sess.startTime} •{' '}
                      <strong className="text-[var(--text-primary)]">
                        {formatMinutes(sess.durationMinutes)}
                      </strong>
                    </div>
                    {sess.notes && (
                      <p className="text-xs text-[var(--text-secondary)] pt-0.5">{sess.notes}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 self-end sm:self-center">
                    <button
                      onClick={() => openEditSessionModal(sess)}
                      className="p-2 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() =>
                        setConfirmDelete({
                          type: 'session',
                          id: sess.id,
                          label: sess.topic,
                        })
                      }
                      className="p-2 rounded-lg text-[var(--text-secondary)] hover:text-red-500 hover:bg-[var(--bg-subtle)]"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Subject Modal */}
      <Modal
        isOpen={subjectModalOpen}
        onClose={() => setSubjectModalOpen(false)}
        title={editingSubject ? 'Edit Subject' : 'Create Study Subject'}
      >
        <form onSubmit={handleSubjectSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Subject Name *</label>
            <input
              type="text"
              required
              value={subjectForm.name}
              onChange={(e) => setSubjectForm({ ...subjectForm, name: e.target.value })}
              placeholder="e.g., Data Structures & Algorithms"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Description</label>
            <input
              type="text"
              value={subjectForm.description}
              onChange={(e) => setSubjectForm({ ...subjectForm, description: e.target.value })}
              placeholder="Core focus areas or course details"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Target Study Hours *</label>
              <input
                type="number"
                min="1"
                required
                value={subjectForm.targetHours}
                onChange={(e) => setSubjectForm({ ...subjectForm, targetHours: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Target Completion Date</label>
              <input
                type="date"
                value={subjectForm.targetDate}
                onChange={(e) => setSubjectForm({ ...subjectForm, targetDate: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Topics Covered</label>
            <input
              type="text"
              value={subjectForm.topicsCovered}
              onChange={(e) => setSubjectForm({ ...subjectForm, topicsCovered: e.target.value })}
              placeholder="Arrays, Trees, Dynamic Programming..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Notes</label>
            <textarea
              rows={2}
              value={subjectForm.notes}
              onChange={(e) => setSubjectForm({ ...subjectForm, notes: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setSubjectModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-[var(--border-color)] text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl mafo-btn-primary text-sm font-medium"
            >
              Save Subject
            </button>
          </div>
        </form>
      </Modal>

      {/* Session Modal */}
      <Modal
        isOpen={sessionModalOpen}
        onClose={() => setSessionModalOpen(false)}
        title={editingSession ? 'Edit Study Session' : 'Log Study Session'}
      >
        <form onSubmit={handleSessionSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Subject *</label>
            <select
              required
              value={sessionForm.subjectId}
              onChange={(e) => setSessionForm({ ...sessionForm, subjectId: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-sm"
            >
              <option value="" disabled>
                Select a subject
              </option>
              {data.subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Topic Studied *</label>
            <input
              type="text"
              required
              value={sessionForm.topic}
              onChange={(e) => setSessionForm({ ...sessionForm, topic: e.target.value })}
              placeholder="e.g., Binary Search Trees & Traversals"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-sm"
            />
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="block text-xs font-medium mb-1">Date *</label>
              <input
                type="date"
                required
                value={sessionForm.date}
                onChange={(e) => setSessionForm({ ...sessionForm, date: e.target.value })}
                className="w-full px-2.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-xs sm:text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Start Time</label>
              <input
                type="time"
                value={sessionForm.startTime}
                onChange={(e) => setSessionForm({ ...sessionForm, startTime: e.target.value })}
                className="w-full px-2.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-xs sm:text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Minutes *</label>
              <input
                type="number"
                min="5"
                step="5"
                required
                value={sessionForm.durationMinutes}
                onChange={(e) =>
                  setSessionForm({ ...sessionForm, durationMinutes: e.target.value })
                }
                className="w-full px-2.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-xs sm:text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Session Notes</label>
            <textarea
              rows={2}
              value={sessionForm.notes}
              onChange={(e) => setSessionForm({ ...sessionForm, notes: e.target.value })}
              placeholder="Key takeaways or problems solved..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setSessionModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-[var(--border-color)] text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl mafo-btn-primary text-sm font-medium"
            >
              Save Session
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(confirmDelete)}
        title={`Delete ${confirmDelete?.type === 'subject' ? 'Subject' : 'Study Session'}?`}
        message={`Are you sure you want to delete "${confirmDelete?.label}"? This action cannot be undone.`}
        onConfirm={() => {
          if (confirmDelete.type === 'subject') onDeleteSubject(confirmDelete.id);
          else onDeleteSession(confirmDelete.id);
          setConfirmDelete(null);
        }}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}

// ============================================================================
// 7. HABIT TRACKER ("Habits")
// ============================================================================
const WEEKDAY_LABELS = [
  { id: 1, short: 'Mon' },
  { id: 2, short: 'Tue' },
  { id: 3, short: 'Wed' },
  { id: 4, short: 'Thu' },
  { id: 5, short: 'Fri' },
  { id: 6, short: 'Sat' },
  { id: 0, short: 'Sun' },
];

const HABIT_ICONS = ['🌅', '💪', '📚', '💻', '💧', '😴', '🥗', '🧘', '✍️', '🎯'];

function HabitsView({
  data,
  todayISO,
  onSaveHabit,
  onDeleteHabit,
  onToggleHabitDate,
  externalTrigger,
  onClearTrigger,
}) {
  const [selectedDate, setSelectedDate] = useState(todayISO);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingHabit, setEditingHabit] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);

  const [form, setForm] = useState({
    name: '',
    description: '',
    frequency: 'daily',
    selectedDays: [1, 2, 3, 4, 5],
    startDate: todayISO,
    target: '',
    icon: '🎯',
  });

  useEffect(() => {
    if (externalTrigger === 'add-habit') {
      openNewHabitModal();
      onClearTrigger();
    }
  }, [externalTrigger]);

  const openNewHabitModal = () => {
    setEditingHabit(null);
    setForm({
      name: '',
      description: '',
      frequency: 'daily',
      selectedDays: [1, 2, 3, 4, 5],
      startDate: todayISO,
      target: '',
      icon: '🎯',
    });
    setModalOpen(true);
  };

  const openEditHabitModal = (habit) => {
    setEditingHabit(habit);
    setForm({
      name: habit.name,
      description: habit.description || '',
      frequency: habit.frequency || 'daily',
      selectedDays: habit.selectedDays || [1, 2, 3, 4, 5],
      startDate: habit.startDate || todayISO,
      target: habit.target || '',
      icon: habit.icon || '🎯',
    });
    setModalOpen(true);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    onSaveHabit({
      id: editingHabit ? editingHabit.id : generateId('hab'),
      name: form.name.trim(),
      description: form.description.trim(),
      frequency: form.frequency,
      selectedDays: form.frequency === 'daily' ? [0, 1, 2, 3, 4, 5, 6] : form.selectedDays,
      startDate: form.startDate || todayISO,
      target: form.target.trim(),
      icon: form.icon,
    });
    setModalOpen(false);
  };

  const activeHabitsForDate = useMemo(
    () => data.habits.filter((h) => isHabitScheduledOnDate(h, selectedDate)),
    [data.habits, selectedDate]
  );

  const completedForDate = activeHabitsForDate.filter(
    (h) => data.habitLogs?.[h.id]?.[selectedDate]
  ).length;
  const remainingForDate = activeHabitsForDate.length - completedForDate;
  const dailyPct =
    activeHabitsForDate.length > 0
      ? Math.round((completedForDate / activeHabitsForDate.length) * 100)
      : 0;

  // Weekly completion percentage (Monday -> Sunday of selectedDate's week)
  const weeklyPct = useMemo(() => {
    const mon = getMondayOfWeekISO(selectedDate);
    let scheduledTotal = 0;
    let completedTotal = 0;
    for (let i = 0; i < 7; i++) {
      const d = addDaysISO(mon, i);
      if (d > todayISO) break;
      data.habits.forEach((h) => {
        if (isHabitScheduledOnDate(h, d)) {
          scheduledTotal += 1;
          if (data.habitLogs?.[h.id]?.[d]) completedTotal += 1;
        }
      });
    }
    return scheduledTotal > 0 ? Math.round((completedTotal / scheduledTotal) * 100) : 0;
  }, [data.habits, data.habitLogs, selectedDate, todayISO]);

  // 28-day heatmap array
  const heatmapDays = useMemo(() => {
    const days = [];
    for (let i = 27; i >= 0; i--) {
      const d = addDaysISO(todayISO, -i);
      const sched = data.habits.filter((h) => isHabitScheduledOnDate(h, d));
      const done = sched.filter((h) => data.habitLogs?.[h.id]?.[d]);
      const ratio = sched.length > 0 ? done.length / sched.length : 0;
      days.push({ date: d, ratio, doneCount: done.length, totalCount: sched.length });
    }
    return days;
  }, [data.habits, data.habitLogs, todayISO]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Habits</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Build daily discipline with date-locked completion logs and streaks.
          </p>
        </div>
        <button
          onClick={openNewHabitModal}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl mafo-btn-primary text-sm font-medium self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          New Habit
        </button>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-4 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] mafo-card">
          <div className="text-xs text-[var(--text-secondary)]">Completed ({selectedDate === todayISO ? 'Today' : selectedDate})</div>
          <div className="text-xl sm:text-2xl font-bold mt-1 text-[var(--accent)]">
            {completedForDate}
          </div>
        </div>
        <div className="p-4 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] mafo-card">
          <div className="text-xs text-[var(--text-secondary)]">Remaining</div>
          <div className="text-xl sm:text-2xl font-bold mt-1">{remainingForDate}</div>
        </div>
        <div className="p-4 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] mafo-card">
          <div className="text-xs text-[var(--text-secondary)]">Daily Completion</div>
          <div className="text-xl sm:text-2xl font-bold mt-1">{dailyPct}%</div>
        </div>
        <div className="p-4 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] mafo-card">
          <div className="text-xs text-[var(--text-secondary)]">Weekly Completion</div>
          <div className="text-xl sm:text-2xl font-bold mt-1">{weeklyPct}%</div>
        </div>
      </div>

      {/* Date Switcher */}
      <div className="flex items-center justify-between p-3.5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)]">
        <button
          onClick={() => setSelectedDate(addDaysISO(selectedDate, -1))}
          className="p-2 rounded-xl hover:bg-[var(--bg-subtle)]"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <div className="text-center">
          <div className="text-sm font-semibold">
            {selectedDate === todayISO ? 'Today • ' : ''}
            {formatReadableDate(selectedDate)}
          </div>
          {selectedDate !== todayISO && (
            <button
              onClick={() => setSelectedDate(todayISO)}
              className="text-xs text-[var(--accent)] hover:underline"
            >
              Jump back to Today
            </button>
          )}
        </div>
        <button
          onClick={() => {
            if (selectedDate < todayISO) setSelectedDate(addDaysISO(selectedDate, 1));
          }}
          disabled={selectedDate >= todayISO}
          className="p-2 rounded-xl hover:bg-[var(--bg-subtle)] disabled:opacity-30"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {/* Habit Checklist */}
      {data.habits.length === 0 ? (
        <EmptyState
          icon={CheckCircle2}
          title="No habits created yet"
          description="Add daily habits like Wake up early, Exercise, or Read books to start tracking your streaks."
          actionLabel="Create Your First Habit"
          onAction={openNewHabitModal}
        />
      ) : (
        <div className="space-y-3">
          {data.habits.map((habit) => {
            const scheduled = isHabitScheduledOnDate(habit, selectedDate);
            const isCompleted = Boolean(data.habitLogs?.[habit.id]?.[selectedDate]);
            const streaks = calculateHabitStreaks(habit, data.habitLogs?.[habit.id] || {}, todayISO);

            return (
              <div
                key={habit.id}
                className={`p-4 rounded-2xl border transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  isCompleted
                    ? 'bg-[var(--accent-light)] border-[var(--accent)]/40'
                    : 'bg-[var(--bg-card)] border-[var(--border-color)]'
                }`}
              >
                <div className="flex items-start gap-3.5">
                  <button
                    disabled={!scheduled}
                    onClick={() => onToggleHabitDate(habit.id, selectedDate)}
                    className={`mt-0.5 w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                      !scheduled
                        ? 'opacity-30 cursor-not-allowed border-[var(--border-color)]'
                        : isCompleted
                        ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                        : 'border-[var(--border-color)] hover:border-[var(--accent)] bg-[var(--bg-main)]'
                    }`}
                  >
                    {isCompleted && <Check className="w-4 h-4" />}
                  </button>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-lg">{habit.icon || '🎯'}</span>
                      <span
                        className={`text-base font-semibold ${
                          isCompleted ? 'line-through text-[var(--text-secondary)]' : ''
                        }`}
                      >
                        {habit.name}
                      </span>
                      {!scheduled && (
                        <span className="text-[11px] px-2 py-0.5 rounded-md bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
                          Rest Day
                        </span>
                      )}
                    </div>
                    {habit.description && (
                      <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                        {habit.description}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-3 mt-2 text-xs">
                      <span className="inline-flex items-center gap-1 font-medium text-[var(--accent)]">
                        <Flame className="w-3.5 h-3.5" />
                        Current: {streaks.current}d
                      </span>
                      <span className="inline-flex items-center gap-1 text-[var(--text-secondary)]">
                        <Award className="w-3.5 h-3.5" />
                        Longest: {streaks.longest}d
                      </span>
                      {habit.target && (
                        <span className="text-[var(--text-secondary)]">Goal: {habit.target}</span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 self-end sm:self-center">
                  <button
                    onClick={() => openEditHabitModal(habit)}
                    className="p-2 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() =>
                      setConfirmDelete({ id: habit.id, label: habit.name })
                    }
                    className="p-2 rounded-lg text-[var(--text-secondary)] hover:text-red-500 hover:bg-[var(--bg-subtle)]"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 28-Day Consistency Heatmap */}
      <div className="p-5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] mafo-card space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">28-Day Consistency Heatmap</h2>
          <span className="text-xs text-[var(--text-secondary)]">Click a day to inspect</span>
        </div>
        <div className="grid grid-cols-7 sm:grid-cols-14 gap-2">
          {heatmapDays.map((day) => {
            let bgClass = 'bg-[var(--bg-subtle)]';
            if (day.ratio >= 0.8) bgClass = 'bg-[#10B981] text-white';
            else if (day.ratio >= 0.4) bgClass = 'bg-[#10B981]/60';
            else if (day.ratio > 0) bgClass = 'bg-[#10B981]/30';

            return (
              <button
                key={day.date}
                onClick={() => setSelectedDate(day.date)}
                title={`${day.date}: ${day.doneCount}/${day.totalCount} habits`}
                className={`h-10 rounded-xl flex flex-col items-center justify-center text-[11px] font-medium border transition-transform hover:scale-105 ${bgClass} ${
                  selectedDate === day.date
                    ? 'ring-2 ring-[var(--accent)] border-transparent'
                    : 'border-[var(--border-color)]'
                }`}
              >
                <span>{day.date.slice(8)}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Add/Edit Habit Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingHabit ? 'Edit Habit' : 'Create New Habit'}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Habit Name *</label>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g., Wake up early at 6:00 AM"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Icon</label>
            <div className="flex flex-wrap gap-2">
              {HABIT_ICONS.map((ic) => (
                <button
                  type="button"
                  key={ic}
                  onClick={() => setForm({ ...form, icon: ic })}
                  className={`w-9 h-9 rounded-xl border text-base flex items-center justify-center ${
                    form.icon === ic
                      ? 'border-[var(--accent)] bg-[var(--accent-light)]'
                      : 'border-[var(--border-color)] bg-[var(--bg-main)]'
                  }`}
                >
                  {ic}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Description (Optional)</label>
            <input
              type="text"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Why this habit matters..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Frequency</label>
            <select
              value={form.frequency}
              onChange={(e) => setForm({ ...form, frequency: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-sm"
            >
              <option value="daily">Daily (Every day)</option>
              <option value="weekdays">Selected Weekdays</option>
              <option value="custom">Custom Days</option>
            </select>
          </div>
          {form.frequency !== 'daily' && (
            <div>
              <label className="block text-xs font-medium mb-1">Select Active Days</label>
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAY_LABELS.map((d) => {
                  const active = form.selectedDays.includes(d.id);
                  return (
                    <button
                      type="button"
                      key={d.id}
                      onClick={() => {
                        const next = active
                          ? form.selectedDays.filter((x) => x !== d.id)
                          : [...form.selectedDays, d.id];
                        setForm({ ...form, selectedDays: next.length ? next : [d.id] });
                      }}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
                        active
                          ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                          : 'bg-[var(--bg-main)] border-[var(--border-color)]'
                      }`}
                    >
                      {d.short}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Start Date</label>
              <input
                type="date"
                value={form.startDate}
                onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Target (Optional)</label>
              <input
                type="text"
                value={form.target}
                onChange={(e) => setForm({ ...form, target: e.target.value })}
                placeholder="e.g., 30 mins / 3 Litres"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-[var(--border-color)] text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl mafo-btn-primary text-sm font-medium"
            >
              Save Habit
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(confirmDelete)}
        title="Delete Habit?"
        message={`Are you sure you want to delete "${confirmDelete?.label}" and its completion history?`}
        onConfirm={() => {
          onDeleteHabit(confirmDelete.id);
          setConfirmDelete(null);
        }}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}

// ============================================================================
// 8. PLANS AND CALENDAR ("Plans") — Monday-First, Month / Week / Day Views
// ============================================================================
const PLAN_CATEGORIES = ['Personal', 'Studies', 'Career', 'Projects', 'Entertainment', 'Other'];

const CATEGORY_COLORS = {
  Personal: 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/25',
  Studies: 'bg-teal-500/15 text-teal-400 border border-teal-500/25',
  Career: 'bg-cyan-500/15 text-cyan-400 border border-cyan-500/25',
  Projects: 'bg-lime-500/15 text-lime-400 border border-lime-500/25',
  Entertainment: 'bg-sky-500/15 text-sky-400 border border-sky-500/25',
  Other: 'bg-slate-500/15 text-slate-400 border border-slate-500/25',
};

function PlansCalendarView({
  data,
  todayISO,
  onSavePlan,
  onDeletePlan,
  onTogglePlanComplete,
  externalTrigger,
  onClearTrigger,
}) {
  const [viewMode, setViewMode] = useState('month'); // 'month' | 'week' | 'day'
  const [cursorDate, setCursorDate] = useState(todayISO);
  const [selectedDate, setSelectedDate] = useState(todayISO);
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);

  const [form, setForm] = useState({
    title: '',
    description: '',
    startDate: todayISO,
    dueDate: todayISO,
    startTime: '',
    category: 'Personal',
    priority: 'Medium',
    status: 'Pending',
  });

  useEffect(() => {
    if (externalTrigger === 'add-task') {
      openNewPlanModal(todayISO);
      onClearTrigger();
    }
  }, [externalTrigger]);

  const openNewPlanModal = (dateStr = selectedDate) => {
    setEditingPlan(null);
    setForm({
      title: '',
      description: '',
      startDate: dateStr,
      dueDate: dateStr,
      startTime: '',
      category: 'Personal',
      priority: 'Medium',
      status: 'Pending',
    });
    setModalOpen(true);
  };

  const openEditPlanModal = (plan) => {
    setEditingPlan(plan);
    setForm({
      title: plan.title,
      description: plan.description || '',
      startDate: plan.startDate || plan.dueDate || todayISO,
      dueDate: plan.dueDate || plan.startDate || todayISO,
      startTime: plan.startTime || '',
      category: plan.category || 'Personal',
      priority: plan.priority || 'Medium',
      status: plan.status || 'Pending',
    });
    setModalOpen(true);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    onSavePlan({
      id: editingPlan ? editingPlan.id : generateId('plan'),
      title: form.title.trim(),
      description: form.description.trim(),
      startDate: form.startDate || form.dueDate || todayISO,
      dueDate: form.dueDate || form.startDate || todayISO,
      startTime: form.startTime,
      category: form.category,
      priority: form.priority,
      status: form.status,
    });
    setModalOpen(false);
  };

  // Filtered plans
  const filteredPlans = useMemo(() => {
    return data.plans.filter((p) => {
      if (categoryFilter !== 'All' && p.category !== categoryFilter) return false;
      if (statusFilter === 'Completed' && p.status !== 'Completed') return false;
      if (statusFilter === 'Pending' && p.status === 'Completed') return false;
      if (
        statusFilter === 'Overdue' &&
        (p.status === 'Completed' || (p.dueDate || p.startDate) >= todayISO)
      ) {
        return false;
      }
      return true;
    });
  }, [data.plans, categoryFilter, statusFilter, todayISO]);

  // Month Calendar Grid (Monday first)
  const monthGrid = useMemo(() => {
    const [y, m] = cursorDate.split('-').map(Number);
    const firstOfMonth = `${y}-${String(m).padStart(2, '0')}-01`;
    const startMonday = getMondayOfWeekISO(firstOfMonth);
    const cells = [];
    for (let i = 0; i < 42; i++) {
      const iso = addDaysISO(startMonday, i);
      cells.push({
        iso,
        inMonth: iso.startsWith(`${y}-${String(m).padStart(2, '0')}`),
        dayNum: Number(iso.slice(8)),
      });
    }
    return cells;
  }, [cursorDate]);

  // Week Calendar Grid (Monday first)
  const weekGrid = useMemo(() => {
    const mon = getMondayOfWeekISO(cursorDate);
    return Array.from({ length: 7 }, (_, i) => addDaysISO(mon, i));
  }, [cursorDate]);

  const navigateCalendar = (dir) => {
    if (viewMode === 'month') {
      const [y, m] = cursorDate.split('-').map(Number);
      const dt = new Date(Date.UTC(y, m - 1 + dir, 1));
      setCursorDate(dt.toISOString().slice(0, 10));
    } else if (viewMode === 'week') {
      setCursorDate(addDaysISO(cursorDate, dir * 7));
    } else {
      const next = addDaysISO(cursorDate, dir);
      setCursorDate(next);
      setSelectedDate(next);
    }
  };

  const monthTitle = useMemo(() => {
    const [y, m] = cursorDate.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, 1));
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'UTC',
      month: 'long',
      year: 'numeric',
    }).format(dt);
  }, [cursorDate]);

  const plansForSelectedDate = useMemo(
    () =>
      filteredPlans.filter(
        (p) => p.dueDate === selectedDate || p.startDate === selectedDate
      ),
    [filteredPlans, selectedDate]
  );

  const overdueCount = data.plans.filter(
    (p) => p.status !== 'Completed' && (p.dueDate || p.startDate) < todayISO
  ).length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Plans & Calendar</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Schedule goals, deadlines, and reminders across Monday-first views.
          </p>
        </div>
        <button
          onClick={() => openNewPlanModal(selectedDate)}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl mafo-btn-primary text-sm font-medium self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          New Plan
        </button>
      </div>

      {/* View Switcher & Filters */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 p-4 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)]">
        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-xl bg-[var(--bg-subtle)] p-1">
            {[
              { id: 'month', label: 'Monthly' },
              { id: 'week', label: 'Weekly' },
              { id: 'day', label: 'Daily' },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setViewMode(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  viewMode === tab.id
                    ? 'bg-[var(--bg-card)] text-[var(--accent)] shadow-sm'
                    : 'text-[var(--text-secondary)]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 ml-2">
            <button
              onClick={() => navigateCalendar(-1)}
              className="p-2 rounded-lg hover:bg-[var(--bg-subtle)]"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-sm font-semibold min-w-[120px] text-center">{monthTitle}</span>
            <button
              onClick={() => navigateCalendar(1)}
              className="p-2 rounded-lg hover:bg-[var(--bg-subtle)]"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-xs font-medium"
          >
            <option value="All">All Categories</option>
            {PLAN_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-xs font-medium"
          >
            <option value="All">All Statuses</option>
            <option value="Pending">Pending</option>
            <option value="Completed">Completed</option>
            <option value="Overdue">Overdue ({overdueCount})</option>
          </select>
        </div>
      </div>

      {/* MONTHLY VIEW */}
      {viewMode === 'month' && (
        <div className="p-3 sm:p-5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] mafo-card">
          <div className="grid grid-cols-7 gap-1 text-center text-xs font-semibold text-[var(--text-secondary)] pb-2">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
              <div key={d}>{d}</div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
            {monthGrid.map((cell) => {
              const dayPlans = filteredPlans.filter(
                (p) => p.dueDate === cell.iso || p.startDate === cell.iso
              );
              const isToday = cell.iso === todayISO;
              const isSelected = cell.iso === selectedDate;
              return (
                <button
                  key={cell.iso}
                  onClick={() => {
                    setSelectedDate(cell.iso);
                    setCursorDate(cell.iso);
                  }}
                  className={`min-h-[64px] sm:min-h-[84px] p-1.5 rounded-xl border text-left flex flex-col justify-between transition-all ${
                    isSelected
                      ? 'border-[var(--accent)] bg-[var(--accent-light)]/60'
                      : 'border-[var(--border-color)] bg-[var(--bg-main)] hover:border-[var(--accent)]/50'
                  } ${!cell.inMonth ? 'opacity-40' : ''}`}
                >
                  <span
                    className={`w-6 h-6 rounded-full text-xs font-semibold flex items-center justify-center ${
                      isToday ? 'bg-[var(--accent)] text-white' : ''
                    }`}
                  >
                    {cell.dayNum}
                  </span>
                  <div className="space-y-0.5 w-full overflow-hidden">
                    {dayPlans.slice(0, 2).map((p) => (
                      <div
                        key={p.id}
                        className={`text-[10px] px-1.5 py-0.5 rounded truncate font-medium ${
                          CATEGORY_COLORS[p.category] || CATEGORY_COLORS.Other
                        }`}
                      >
                        {p.title}
                      </div>
                    ))}
                    {dayPlans.length > 2 && (
                      <div className="text-[10px] text-[var(--text-secondary)] pl-1">
                        +{dayPlans.length - 2} more
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* WEEKLY VIEW */}
      {viewMode === 'week' && (
        <div className="grid grid-cols-1 sm:grid-cols-7 gap-2.5">
          {weekGrid.map((iso, idx) => {
            const dayPlans = filteredPlans.filter(
              (p) => p.dueDate === iso || p.startDate === iso
            );
            const isToday = iso === todayISO;
            return (
              <div
                key={iso}
                onClick={() => setSelectedDate(iso)}
                className={`p-3 rounded-2xl border cursor-pointer min-h-[160px] space-y-2 ${
                  selectedDate === iso
                    ? 'border-[var(--accent)] bg-[var(--bg-card)]'
                    : 'border-[var(--border-color)] bg-[var(--bg-card)]'
                }`}
              >
                <div className="flex items-center justify-between border-b border-[var(--border-color)] pb-1.5">
                  <span className="text-xs font-semibold text-[var(--text-secondary)]">
                    {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][idx]}
                  </span>
                  <span
                    className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                      isToday ? 'bg-[var(--accent)] text-white' : ''
                    }`}
                  >
                    {iso.slice(8)}
                  </span>
                </div>
                <div className="space-y-1.5">
                  {dayPlans.map((p) => (
                    <div
                      key={p.id}
                      className={`p-2 rounded-lg text-xs font-medium ${
                        CATEGORY_COLORS[p.category] || CATEGORY_COLORS.Other
                      }`}
                    >
                      <div className="truncate">{p.title}</div>
                      {p.startTime && <div className="text-[10px] opacity-80">{p.startTime}</div>}
                    </div>
                  ))}
                  {dayPlans.length === 0 && (
                    <div className="text-[11px] text-[var(--text-secondary)] text-center py-4">
                      No plans
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* SELECTED DATE / DAILY DETAILS PANEL */}
      <div className="p-5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] mafo-card space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold">
              Plans for {formatReadableDate(selectedDate)}
              {selectedDate === todayISO ? ' (Today)' : ''}
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              {plansForSelectedDate.length} scheduled item(s)
            </p>
          </div>
          <button
            onClick={() => openNewPlanModal(selectedDate)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--accent-light)] text-[var(--accent)] text-xs font-semibold self-start"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Plan on This Date
          </button>
        </div>

        {plansForSelectedDate.length === 0 ? (
          <div className="text-center py-8 border border-dashed border-[var(--border-color)] rounded-xl text-sm text-[var(--text-secondary)]">
            No plans scheduled for this date.
          </div>
        ) : (
          <div className="space-y-2.5">
            {plansForSelectedDate.map((plan) => {
              const done = plan.status === 'Completed';
              const overdue = !done && (plan.dueDate || plan.startDate) < todayISO;
              return (
                <div
                  key={plan.id}
                  className="p-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] flex items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-3">
                    <button
                      onClick={() => onTogglePlanComplete(plan.id)}
                      className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                        done
                          ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                          : 'border-[var(--border-color)] hover:border-[var(--accent)]'
                      }`}
                    >
                      {done && <Check className="w-3.5 h-3.5" />}
                    </button>
                    <div>
                      <div
                        className={`text-sm font-semibold ${
                          done ? 'line-through text-[var(--text-secondary)]' : ''
                        }`}
                      >
                        {plan.title}
                      </div>
                      {plan.description && (
                        <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                          {plan.description}
                        </p>
                      )}
                      <div className="flex flex-wrap items-center gap-2 mt-2">
                        <span
                          className={`text-[11px] px-2 py-0.5 rounded-md font-medium ${
                            CATEGORY_COLORS[plan.category] || CATEGORY_COLORS.Other
                          }`}
                        >
                          {plan.category}
                        </span>
                        <span className="text-[11px] px-2 py-0.5 rounded-md bg-[var(--bg-subtle)] font-medium">
                          {plan.priority}
                        </span>
                        {plan.startTime && (
                          <span className="text-[11px] text-[var(--text-secondary)]">
                            ⏰ {plan.startTime}
                          </span>
                        )}
                        {overdue && (
                          <span className="text-[11px] px-2 py-0.5 rounded-md bg-red-500/15 text-red-500 font-semibold">
                            Overdue
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      onClick={() => openEditPlanModal(plan)}
                      className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() =>
                        setConfirmDelete({ id: plan.id, label: plan.title })
                      }
                      className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-red-500 hover:bg-[var(--bg-subtle)]"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add/Edit Plan Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingPlan ? 'Edit Plan' : 'Create New Plan'}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Plan Title *</label>
            <input
              type="text"
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="e.g., Complete System Design Module"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Description</label>
            <textarea
              rows={2}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Details, checklist notes, or location..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Start Date</label>
              <input
                type="date"
                value={form.startDate}
                onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Due Date *</label>
              <input
                type="date"
                required
                value={form.dueDate}
                onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-sm"
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="block text-xs font-medium mb-1">Start Time</label>
              <input
                type="time"
                value={form.startTime}
                onChange={(e) => setForm({ ...form, startTime: e.target.value })}
                className="w-full px-2.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-xs sm:text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Category</label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="w-full px-2.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-xs sm:text-sm"
              >
                {PLAN_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Priority</label>
              <select
                value={form.priority}
                onChange={(e) => setForm({ ...form, priority: e.target.value })}
                className="w-full px-2.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-xs sm:text-sm"
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
              </select>
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Status</label>
            <select
              value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-sm"
            >
              <option value="Pending">Pending</option>
              <option value="Completed">Completed</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-[var(--border-color)] text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl mafo-btn-primary text-sm font-medium"
            >
              Save Plan
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(confirmDelete)}
        title="Delete Plan?"
        message={`Remove "${confirmDelete?.label}" from your plans?`}
        onConfirm={() => {
          onDeletePlan(confirmDelete.id);
          setConfirmDelete(null);
        }}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}

// ============================================================================
// 9. MOVIE WATCHLIST ("Movies") — Cinematic 2:3 Poster Library
// ============================================================================
const MOVIE_STATUSES = ['Want to Watch', 'Currently Watching', 'Watched', 'Favourite'];

function MoviesView({
  data,
  onSaveMovie,
  onDeleteMovie,
  externalTrigger,
  onClearTrigger,
}) {
  const [statusTab, setStatusTab] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedMovie, setSelectedMovie] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingMovie, setEditingMovie] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [uploadError, setUploadError] = useState('');

  const [form, setForm] = useState({
    title: '',
    posterDataUrl: '',
    releaseYear: '',
    genre: '',
    language: '',
    rating: 0,
    notes: '',
    status: 'Want to Watch',
  });

  useEffect(() => {
    if (externalTrigger === 'add-movie') {
      openNewMovieModal();
      onClearTrigger();
    }
  }, [externalTrigger]);

  const openNewMovieModal = () => {
    setEditingMovie(null);
    setUploadError('');
    setForm({
      title: '',
      posterDataUrl: '',
      releaseYear: '',
      genre: '',
      language: '',
      rating: 0,
      notes: '',
      status: 'Want to Watch',
    });
    setModalOpen(true);
  };

  const openEditMovieModal = (movie) => {
    setEditingMovie(movie);
    setUploadError('');
    setForm({
      title: movie.title,
      posterDataUrl: movie.posterDataUrl || '',
      releaseYear: movie.releaseYear || '',
      genre: movie.genre || '',
      language: movie.language || '',
      rating: movie.rating || 0,
      notes: movie.notes || '',
      status: movie.status || 'Want to Watch',
    });
    setSelectedMovie(null);
    setModalOpen(true);
  };

  const handlePosterUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const validTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    if (!validTypes.includes(file.type)) {
      setUploadError('Please upload a JPG, JPEG, PNG, or WEBP image.');
      return;
    }
    setUploadError('');
    const reader = new FileReader();
    reader.onload = () => {
      setForm((prev) => ({ ...prev, posterDataUrl: reader.result }));
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    onSaveMovie({
      id: editingMovie ? editingMovie.id : generateId('mov'),
      title: form.title.trim(),
      posterDataUrl: form.posterDataUrl,
      releaseYear: form.releaseYear.trim(),
      genre: form.genre.trim(),
      language: form.language.trim(),
      rating: Number(form.rating) || 0,
      notes: form.notes.trim(),
      status: form.status,
      addedAt: editingMovie ? editingMovie.addedAt : Date.now(),
    });
    setModalOpen(false);
  };

  const filteredMovies = useMemo(() => {
    return data.movies.filter((m) => {
      if (statusTab !== 'All' && m.status !== statusTab) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchTitle = m.title.toLowerCase().includes(q);
        const matchGenre = (m.genre || '').toLowerCase().includes(q);
        const matchLang = (m.language || '').toLowerCase().includes(q);
        if (!matchTitle && !matchGenre && !matchLang) return false;
      }
      return true;
    });
  }, [data.movies, statusTab, searchQuery]);

  const statusBadgeColor = (status) => {
    switch (status) {
      case 'Favourite':
        return 'bg-[#047857]/95 text-[#ECFDF5] border border-emerald-300/35 backdrop-blur-md';
      case 'Currently Watching':
        return 'bg-[#065F46]/95 text-[#6EE7B7] border border-emerald-400/40 backdrop-blur-md';
      case 'Watched':
        return 'bg-[#0F766E]/90 text-white border border-teal-300/30 backdrop-blur-md';
      default:
        return 'bg-[#050706]/85 text-[#ECFDF5] border border-emerald-500/20 backdrop-blur-md';
    }
  };

  return (
    <div className="space-y-6">
      {/* Cinematic Header Banner */}
      <div
        className="relative overflow-hidden p-5 sm:p-7 rounded-2xl text-[#ECFDF5] border border-emerald-500/25 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-2xl mafo-enter"
        style={{
          background:
            'linear-gradient(135deg, #050706 0%, #09140E 55%, #0D2318 100%)',
        }}
      >
        <div
          className="pointer-events-none absolute -right-16 -top-20 w-80 h-80 rounded-full opacity-40 blur-3xl mafo-pulse-slow"
          style={{ background: 'radial-gradient(circle, #10B981 0%, transparent 70%)' }}
        />
        <div className="relative space-y-1.5">
          <div className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#34D399]">
            <Film className="w-3.5 h-3.5" />
            <span>Personal Cinema Vault</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Movies</h1>
          <p className="text-xs sm:text-sm text-[#ECFDF5]/70 max-w-xl">
            Curate your personal watchlist, upload custom 2:3 posters, and archive films that inspire you.
          </p>
        </div>
        <button
          onClick={openNewMovieModal}
          className="relative inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl mafo-btn-primary text-sm font-semibold self-start sm:self-center"
        >
          <Plus className="w-4 h-4" />
          Add Movie
        </button>
      </div>

      {/* Category Filter Tabs & Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {['All', ...MOVIE_STATUSES].map((tab) => (
            <button
              key={tab}
              onClick={() => setStatusTab(tab)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all ${
                statusTab === tab
                  ? 'mafo-btn-primary'
                  : 'bg-[var(--bg-card)] border border-[var(--border-color)] text-[var(--text-secondary)] hover:border-[var(--accent)]'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-64">
          <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search movies, genre..."
            className="w-full pl-9 pr-3.5 py-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] text-sm"
          />
        </div>
      </div>

      {/* Movie Poster Grid */}
      {data.movies.length === 0 ? (
        <EmptyState
          icon={Film}
          title="No movies added yet"
          description="Your personal movie collection starts here. Upload your favorite posters and build your watchlist."
          actionLabel="Add Your First Movie"
          onAction={openNewMovieModal}
        />
      ) : filteredMovies.length === 0 ? (
        <div className="text-center py-12 text-sm text-[var(--text-secondary)]">
          No movies match your current filter.
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
          {filteredMovies.map((movie) => (
            <div
              key={movie.id}
              onClick={() => setSelectedMovie(movie)}
              className="group cursor-pointer rounded-2xl overflow-hidden bg-[var(--bg-card)] border border-[var(--border-color)] hover:border-[var(--accent)] transition-all duration-300 mafo-card flex flex-col"
            >
              {/* 2:3 Aspect Ratio Poster with Cinematic Vignette */}
              <div className="relative aspect-[2/3] w-full bg-[#070A08] overflow-hidden">
                {movie.posterDataUrl ? (
                  <>
                    <img
                      src={movie.posterDataUrl}
                      alt={movie.title}
                      className="w-full h-full object-cover group-hover:scale-[1.05] transition-transform duration-500 ease-out"
                    />
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/25" />
                  </>
                ) : (
                  <div
                    className="w-full h-full flex flex-col items-center justify-center p-4 text-center text-[#ECFDF5]/85"
                    style={{
                      background: 'linear-gradient(165deg, #0D1A13 0%, #050706 100%)',
                    }}
                  >
                    <Film className="w-9 h-9 text-[#10B981]/85 mb-2" />
                    <span className="text-xs font-semibold line-clamp-2">{movie.title}</span>
                    <span className="text-[10px] text-emerald-200/40 mt-1">No Poster Uploaded</span>
                  </div>
                )}

                <span
                  className={`absolute top-2.5 left-2.5 text-[10px] font-semibold px-2 py-0.5 rounded-md ${statusBadgeColor(
                    movie.status
                  )}`}
                >
                  {movie.status}
                </span>

                {movie.rating > 0 && (
                  <span className="absolute bottom-2.5 right-2.5 bg-[#050706]/85 border border-emerald-400/35 text-[#34D399] text-xs font-bold px-2 py-0.5 rounded-md flex items-center gap-1 backdrop-blur-md">
                    <Star className="w-3 h-3 fill-[#34D399] text-[#34D399]" />
                    {movie.rating}
                  </span>
                )}
              </div>

              <div className="p-3 space-y-1 flex-1 flex flex-col justify-between">
                <h3 className="text-sm font-bold line-clamp-1 group-hover:text-[var(--accent)] transition-colors">
                  {movie.title}
                </h3>
                <div className="text-xs text-[var(--text-secondary)] flex items-center justify-between">
                  <span>{movie.releaseYear || '—'}</span>
                  <span className="truncate max-w-[100px]">{movie.genre || ''}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Movie Detail View Modal */}
      <Modal
        isOpen={Boolean(selectedMovie)}
        onClose={() => setSelectedMovie(null)}
        title={selectedMovie?.title || 'Movie Details'}
        maxWidth="max-w-2xl"
      >
        {selectedMovie && (
          <div className="flex flex-col sm:flex-row gap-5">
            <div className="w-40 sm:w-48 aspect-[2/3] rounded-xl overflow-hidden bg-[var(--bg-subtle)] shrink-0 mx-auto sm:mx-0 border border-[var(--border-color)]">
              {selectedMovie.posterDataUrl ? (
                <img
                  src={selectedMovie.posterDataUrl}
                  alt={selectedMovie.title}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center text-[var(--text-secondary)]">
                  <Film className="w-8 h-8 mb-2" />
                  <span className="text-xs">No Poster</span>
                </div>
              )}
            </div>

            <div className="flex-1 space-y-4">
              <div className="space-y-1">
                <h2 className="text-xl font-bold">{selectedMovie.title}</h2>
                <div className="flex flex-wrap gap-2 text-xs text-[var(--text-secondary)]">
                  {selectedMovie.releaseYear && <span>Year: {selectedMovie.releaseYear}</span>}
                  {selectedMovie.genre && <span>• {selectedMovie.genre}</span>}
                  {selectedMovie.language && <span>• {selectedMovie.language}</span>}
                </div>
              </div>

              {/* Move Status */}
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Watchlist Category
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {MOVIE_STATUSES.map((st) => (
                    <button
                      key={st}
                      onClick={() => {
                        const updated = { ...selectedMovie, status: st };
                        onSaveMovie(updated);
                        setSelectedMovie(updated);
                      }}
                      className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border ${
                        selectedMovie.status === st
                          ? 'bg-[var(--accent)] text-white border-[var(--accent)]'
                          : 'border-[var(--border-color)] bg-[var(--bg-main)]'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>

              {/* Quick Rating */}
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Your Rating (1–5)
                </label>
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((num) => (
                    <button
                      key={num}
                      onClick={() => {
                        const updated = { ...selectedMovie, rating: num };
                        onSaveMovie(updated);
                        setSelectedMovie(updated);
                      }}
                      className="p-1.5 rounded-lg hover:bg-[var(--bg-subtle)]"
                    >
                      <Star
                        className={`w-5 h-5 ${
                          num <= (selectedMovie.rating || 0)
                            ? 'fill-[#10B981] text-[#10B981]'
                            : 'text-[var(--text-secondary)]'
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>

              {selectedMovie.notes && (
                <div className="p-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-xs leading-relaxed">
                  <span className="font-semibold block mb-1">Personal Notes:</span>
                  {selectedMovie.notes}
                </div>
              )}

              <div className="flex items-center gap-2 pt-2">
                <button
                  onClick={() => openEditMovieModal(selectedMovie)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[var(--border-color)] text-xs font-semibold hover:bg-[var(--bg-subtle)]"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  Edit Movie
                </button>
                <button
                  onClick={() => {
                    setConfirmDelete({ id: selectedMovie.id, label: selectedMovie.title });
                    setSelectedMovie(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600/10 text-red-500 text-xs font-semibold hover:bg-red-600/20"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Add / Edit Movie Modal with Prominent Poster Upload */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingMovie ? 'Edit Movie' : 'Add Movie to Watchlist'}
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Prominent Poster Upload Box */}
          <div className="p-4 rounded-2xl border-2 border-dashed border-[var(--border-color)] bg-[var(--bg-main)] flex flex-col sm:flex-row items-center gap-4">
            <div className="w-28 aspect-[2/3] rounded-xl overflow-hidden bg-[var(--bg-subtle)] border border-[var(--border-color)] flex items-center justify-center shrink-0">
              {form.posterDataUrl ? (
                <img
                  src={form.posterDataUrl}
                  alt="Poster Preview"
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="text-center p-2 text-[var(--text-secondary)]">
                  <Film className="w-6 h-6 mx-auto mb-1 text-[var(--accent)]" />
                  <span className="text-[10px] block">2:3 Poster Preview</span>
                </div>
              )}
            </div>

            <div className="flex-1 space-y-2 text-center sm:text-left">
              <div className="text-sm font-semibold">Upload Movie Poster</div>
              <p className="text-xs text-[var(--text-secondary)]">
                Choose a poster image from your device (JPG, JPEG, PNG, WEBP). Stored locally in your browser.
              </p>
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1">
                <label className="cursor-pointer inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl mafo-btn-primary text-xs font-semibold">
                  <Upload className="w-3.5 h-3.5" />
                  {form.posterDataUrl ? 'Change Poster' : 'Select Poster'}
                  <input
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                    onChange={handlePosterUpload}
                    className="hidden"
                  />
                </label>
                {form.posterDataUrl && (
                  <button
                    type="button"
                    onClick={() => setForm({ ...form, posterDataUrl: '' })}
                    className="px-3 py-2 rounded-xl border border-[var(--border-color)] text-xs font-medium hover:text-red-500"
                  >
                    Remove
                  </button>
                )}
              </div>
              {uploadError && <p className="text-xs text-red-500">{uploadError}</p>}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Movie Name *</label>
            <input
              type="text"
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="e.g., Interstellar"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-sm"
            />
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label className="block text-xs font-medium mb-1">Release Year</label>
              <input
                type="text"
                value={form.releaseYear}
                onChange={(e) => setForm({ ...form, releaseYear: e.target.value })}
                placeholder="2014"
                className="w-full px-3 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Genre</label>
              <input
                type="text"
                value={form.genre}
                onChange={(e) => setForm({ ...form, genre: e.target.value })}
                placeholder="Sci-Fi / Drama"
                className="w-full px-3 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Language</label>
              <input
                type="text"
                value={form.language}
                onChange={(e) => setForm({ ...form, language: e.target.value })}
                placeholder="English / Tamil"
                className="w-full px-3 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Watch Status</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
                className="w-full px-3 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-sm"
              >
                {MOVIE_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Rating (0–5)</label>
              <select
                value={form.rating}
                onChange={(e) => setForm({ ...form, rating: Number(e.target.value) })}
                className="w-full px-3 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-sm"
              >
                <option value={0}>Not Rated</option>
                <option value={1}>1 ★</option>
                <option value={2}>2 ★★</option>
                <option value={3}>3 ★★★</option>
                <option value={4}>4 ★★★★</option>
                <option value={5}>5 ★★★★★</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Personal Notes</label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Why you want to watch it, favorite scenes, or review..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-[var(--border-color)] text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl mafo-btn-primary text-sm font-medium"
            >
              Save Movie
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(confirmDelete)}
        title="Delete Movie?"
        message={`Remove "${confirmDelete?.label}" from your movie watchlist?`}
        onConfirm={() => {
          onDeleteMovie(confirmDelete.id);
          setConfirmDelete(null);
        }}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}

// ============================================================================
// 10. CREATIVE SPACE — Film Ideas, Personal Lessons & Custom Collections
// ============================================================================
function RichTextChapterEditor({ chapter, onSaveChapter }) {
  const [title, setTitle] = useState(chapter.title);
  const [saveStatus, setSaveStatus] = useState('Saved');
  const editorRef = useRef(null);
  const saveTimerRef = useRef(null);

  useEffect(() => {
    setTitle(chapter.title);
    setSaveStatus('Saved');
    if (editorRef.current) {
      editorRef.current.innerHTML = chapter.content || '';
    }
  }, [chapter.id]);

  const triggerAutoSave = useCallback(
    (nextTitle, nextHtml) => {
      setSaveStatus('Saving...');
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => {
        onSaveChapter({
          ...chapter,
          title: nextTitle.trim() || 'Untitled Chapter',
          content: nextHtml,
          updatedAt: new Date().toISOString(),
        });
        setSaveStatus('Saved');
      }, 650);
    },
    [chapter, onSaveChapter]
  );

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, []);

  const applyFormat = (cmd, val = null) => {
    document.execCommand(cmd, false, val);
    if (editorRef.current) {
      triggerAutoSave(title, editorRef.current.innerHTML);
    }
  };

  const handleManualSave = () => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    const html = editorRef.current ? editorRef.current.innerHTML : chapter.content;
    onSaveChapter({
      ...chapter,
      title: title.trim() || 'Untitled Chapter',
      content: html,
      updatedAt: new Date().toISOString(),
    });
    setSaveStatus('Saved');
  };

  return (
    <div className="flex flex-col h-full bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl overflow-hidden mafo-card">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-[var(--border-color)] bg-[var(--bg-subtle)]/50">
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => applyFormat('formatBlock', '<h2>')}
            title="Heading"
            className="p-2 rounded-lg hover:bg-[var(--bg-card)] text-[var(--text-primary)]"
          >
            <Heading2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => applyFormat('formatBlock', '<p>')}
            title="Paragraph"
            className="px-2 py-1.5 rounded-lg hover:bg-[var(--bg-card)] text-xs font-semibold"
          >
            ¶
          </button>
          <button
            type="button"
            onClick={() => applyFormat('bold')}
            title="Bold"
            className="p-2 rounded-lg hover:bg-[var(--bg-card)]"
          >
            <Bold className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => applyFormat('italic')}
            title="Italic"
            className="p-2 rounded-lg hover:bg-[var(--bg-card)]"
          >
            <Italic className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => applyFormat('underline')}
            title="Underline"
            className="p-2 rounded-lg hover:bg-[var(--bg-card)]"
          >
            <Underline className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => applyFormat('insertUnorderedList')}
            title="Bullet List"
            className="p-2 rounded-lg hover:bg-[var(--bg-card)]"
          >
            <List className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => applyFormat('insertOrderedList')}
            title="Numbered List"
            className="p-2 rounded-lg hover:bg-[var(--bg-card)]"
          >
            <ListOrdered className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-3">
          <span
            className={`text-xs font-medium ${
              saveStatus === 'Saving...' ? 'text-[var(--accent)]' : 'text-[var(--text-secondary)]'
            }`}
          >
            {saveStatus}
          </span>
          <button
            type="button"
            onClick={handleManualSave}
            className="px-3 py-1.5 rounded-lg mafo-btn-primary text-xs font-semibold"
          >
            Save
          </button>
        </div>
      </div>

      {/* Manuscript Writing Surface */}
      <div className="p-6 sm:p-10 space-y-5 flex-1 overflow-y-auto max-w-3xl w-full mx-auto">
        <input
          type="text"
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            triggerAutoSave(e.target.value, editorRef.current ? editorRef.current.innerHTML : '');
          }}
          placeholder="Chapter Title..."
          className="w-full text-xl sm:text-2xl font-bold bg-transparent border-b border-[var(--border-color)] pb-3 focus:outline-none focus:border-[var(--accent)] tracking-tight"
        />

        <div
          ref={editorRef}
          contentEditable
          suppressContentEditableWarning
          onInput={(e) => triggerAutoSave(title, e.currentTarget.innerHTML)}
          className="min-h-[360px] text-sm sm:text-base leading-[1.85] focus:outline-none prose-editor max-w-none"
          data-placeholder="Begin writing your scene, dialogue, or story chapter..."
        />
      </div>
    </div>
  );
}

function CreativeSpaceView({
  data,
  todayISO,
  onSaveStory,
  onDeleteStory,
  onSaveChapter,
  onDeleteChapter,
  onReorderChapters,
  onSaveLesson,
  onDeleteLesson,
  onSaveCustomSection,
  onDeleteCustomSection,
  onReorderCustomSections,
  onSaveCustomEntry,
  onDeleteCustomEntry,
  onReorderCustomEntries,
  externalTrigger,
  onClearTrigger,
}) {
  const [activeTab, setActiveTab] = useState('films'); // 'films' | 'lessons' | 'collections'

  // Film Ideas State
  const [activeStoryId, setActiveStoryId] = useState(null);
  const [activeChapterId, setActiveChapterId] = useState(null);
  const [storyModalOpen, setStoryModalOpen] = useState(false);
  const [editingStory, setEditingStory] = useState(null);
  const [storyForm, setStoryForm] = useState({
    title: '',
    description: '',
    genre: '',
    coverDataUrl: '',
  });

  // Personal Lessons State
  const [lessonModalOpen, setLessonModalOpen] = useState(false);
  const [editingLesson, setEditingLesson] = useState(null);
  const [lessonSearch, setLessonSearch] = useState('');
  const [lessonCategoryFilter, setLessonCategoryFilter] = useState('All');
  const [lessonForm, setLessonForm] = useState({
    title: '',
    content: '',
    category: 'Life',
    tags: '',
  });

  // Custom Collections State
  const [activeSectionId, setActiveSectionId] = useState(null);
  const [activeFolderId, setActiveFolderId] = useState(null);
  const [sectionSearch, setSectionSearch] = useState('');
  const [sectionModalOpen, setSectionModalOpen] = useState(false);
  const [editingSection, setEditingSection] = useState(null);
  const [sectionForm, setSectionForm] = useState({
    name: '',
    description: '',
    icon: '📁',
    color: '#10B981',
  });

  const [entryModalOpen, setEntryModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState(null);
  const [entryForm, setEntryForm] = useState({
    title: '',
    type: 'note', // 'note' | 'document' | 'folder' | 'checklist'
    content: '',
    checklistItems: [{ id: generateId('chk'), text: '', done: false }],
  });

  const [confirmDelete, setConfirmDelete] = useState(null);

  useEffect(() => {
    if (externalTrigger === 'add-story') {
      setActiveTab('films');
      openNewStoryModal();
      onClearTrigger();
    } else if (externalTrigger === 'add-lesson') {
      setActiveTab('lessons');
      openNewLessonModal();
      onClearTrigger();
    }
  }, [externalTrigger]);

  // Film Stories Handlers
  const openNewStoryModal = () => {
    setEditingStory(null);
    setStoryForm({ title: '', description: '', genre: '', coverDataUrl: '' });
    setStoryModalOpen(true);
  };

  const openEditStoryModal = (st) => {
    setEditingStory(st);
    setStoryForm({
      title: st.title,
      description: st.description || '',
      genre: st.genre || '',
      coverDataUrl: st.coverDataUrl || '',
    });
    setStoryModalOpen(true);
  };

  const handleStoryCoverUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => setStoryForm((prev) => ({ ...prev, coverDataUrl: reader.result }));
    reader.readAsDataURL(file);
  };

  const handleStorySubmit = (e) => {
    e.preventDefault();
    if (!storyForm.title.trim()) return;
    const id = editingStory ? editingStory.id : generateId('story');
    onSaveStory({
      id,
      title: storyForm.title.trim(),
      description: storyForm.description.trim(),
      genre: storyForm.genre.trim(),
      coverDataUrl: storyForm.coverDataUrl,
      createdAt: editingStory ? editingStory.createdAt : todayISO,
      updatedAt: todayISO,
    });
    setStoryModalOpen(false);
    if (!editingStory) {
      setActiveStoryId(id);
      setActiveChapterId(null);
    }
  };

  const activeStory = data.stories.find((s) => s.id === activeStoryId) || null;
  const storyChapters = useMemo(() => {
    if (!activeStory) return [];
    return data.chapters
      .filter((c) => c.storyId === activeStory.id)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }, [data.chapters, activeStory]);

  const activeChapter =
    storyChapters.find((c) => c.id === activeChapterId) || storyChapters[0] || null;

  const handleCreateChapter = () => {
    if (!activeStory) return;
    const nextNum = storyChapters.length + 1;
    const newChap = {
      id: generateId('chap'),
      storyId: activeStory.id,
      title: `Chapter ${nextNum} — Untitled`,
      content: '<p></p>',
      order: nextNum,
      updatedAt: new Date().toISOString(),
    };
    onSaveChapter(newChap);
    setActiveChapterId(newChap.id);
  };

  const moveChapter = (index, direction) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= storyChapters.length) return;
    const reordered = [...storyChapters];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIdx, 0, moved);
    onReorderChapters(
      activeStory.id,
      reordered.map((c, idx) => ({ ...c, order: idx + 1 }))
    );
  };

  // Personal Lessons Handlers
  const openNewLessonModal = () => {
    setEditingLesson(null);
    setLessonForm({ title: '', content: '', category: 'Life', tags: '' });
    setLessonModalOpen(true);
  };

  const openEditLessonModal = (les) => {
    setEditingLesson(les);
    setLessonForm({
      title: les.title,
      content: les.content,
      category: les.category || 'Life',
      tags: (les.tags || []).join(', '),
    });
    setLessonModalOpen(true);
  };

  const handleLessonSubmit = (e) => {
    e.preventDefault();
    if (!lessonForm.title.trim() || !lessonForm.content.trim()) return;
    onSaveLesson({
      id: editingLesson ? editingLesson.id : generateId('les'),
      title: lessonForm.title.trim(),
      content: lessonForm.content.trim(),
      category: lessonForm.category.trim() || 'Life',
      tags: lessonForm.tags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean),
      createdAt: editingLesson ? editingLesson.createdAt : todayISO,
    });
    setLessonModalOpen(false);
  };

  const lessonCategories = useMemo(() => {
    const set = new Set(['All', ...data.lessons.map((l) => l.category || 'Life')]);
    return Array.from(set);
  }, [data.lessons]);

  const filteredLessons = useMemo(() => {
    return data.lessons
      .filter((l) => {
        if (lessonCategoryFilter !== 'All' && l.category !== lessonCategoryFilter) return false;
        if (lessonSearch.trim()) {
          const q = lessonSearch.toLowerCase();
          return (
            l.title.toLowerCase().includes(q) ||
            l.content.toLowerCase().includes(q) ||
            (l.tags || []).some((t) => t.toLowerCase().includes(q))
          );
        }
        return true;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [data.lessons, lessonCategoryFilter, lessonSearch]);

  // Custom Collections Handlers
  const sortedSections = useMemo(
    () => [...data.customSections].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
    [data.customSections]
  );

  const openNewSectionModal = () => {
    setEditingSection(null);
    setSectionForm({ name: '', description: '', icon: '📁', color: '#10B981' });
    setSectionModalOpen(true);
  };

  const openEditSectionModal = (sec) => {
    setEditingSection(sec);
    setSectionForm({
      name: sec.name,
      description: sec.description || '',
      icon: sec.icon || '📁',
      color: sec.color || '#10B981',
    });
    setSectionModalOpen(true);
  };

  const handleSectionSubmit = (e) => {
    e.preventDefault();
    if (!sectionForm.name.trim()) return;
    const id = editingSection ? editingSection.id : generateId('sec');
    onSaveCustomSection({
      id,
      name: sectionForm.name.trim(),
      description: sectionForm.description.trim(),
      icon: sectionForm.icon || '📁',
      color: sectionForm.color || '#10B981',
      order: editingSection ? editingSection.order : sortedSections.length + 1,
    });
    setSectionModalOpen(false);
    if (!editingSection) {
      setActiveSectionId(id);
      setActiveFolderId(null);
    }
  };

  const moveSection = (index, dir) => {
    const target = index + dir;
    if (target < 0 || target >= sortedSections.length) return;
    const next = [...sortedSections];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    onReorderCustomSections(next.map((s, idx) => ({ ...s, order: idx + 1 })));
  };

  const activeSection = sortedSections.find((s) => s.id === activeSectionId) || null;
  const activeFolder =
    data.customEntries.find((e) => e.id === activeFolderId && e.type === 'folder') || null;

  const sectionEntries = useMemo(() => {
    if (!activeSection) return [];
    return data.customEntries
      .filter((e) => {
        if (e.sectionId !== activeSection.id) return false;
        if (sectionSearch.trim()) {
          const q = sectionSearch.toLowerCase();
          return (
            e.title.toLowerCase().includes(q) || (e.content || '').toLowerCase().includes(q)
          );
        }
        return (e.parentId || null) === (activeFolderId || null);
      })
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }, [data.customEntries, activeSection, activeFolderId, sectionSearch]);

  const openNewEntryModal = (defaultType = 'note') => {
    setEditingEntry(null);
    setEntryForm({
      title: '',
      type: defaultType,
      content: '',
      checklistItems: [{ id: generateId('chk'), text: '', done: false }],
    });
    setEntryModalOpen(true);
  };

  const openEditEntryModal = (entry) => {
    setEditingEntry(entry);
    setEntryForm({
      title: entry.title,
      type: entry.type || 'note',
      content: entry.content || '',
      checklistItems:
        entry.checklistItems && entry.checklistItems.length > 0
          ? entry.checklistItems
          : [{ id: generateId('chk'), text: '', done: false }],
    });
    setEntryModalOpen(true);
  };

  const handleEntrySubmit = (e) => {
    e.preventDefault();
    if (!entryForm.title.trim() || !activeSection) return;
    onSaveCustomEntry({
      id: editingEntry ? editingEntry.id : generateId('ent'),
      sectionId: activeSection.id,
      parentId: editingEntry ? editingEntry.parentId : activeFolderId || null,
      title: entryForm.title.trim(),
      type: entryForm.type,
      content: entryForm.content,
      checklistItems:
        entryForm.type === 'checklist'
          ? entryForm.checklistItems.filter((i) => i.text.trim())
          : [],
      order: editingEntry ? editingEntry.order : sectionEntries.length + 1,
      updatedAt: todayISO,
    });
    setEntryModalOpen(false);
  };

  const moveEntry = (index, dir) => {
    const target = index + dir;
    if (target < 0 || target >= sectionEntries.length) return;
    const next = [...sectionEntries];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    onReorderCustomEntries(next.map((item, idx) => ({ ...item, order: idx + 1 })));
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Creative Space</h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Your personal writing studio for film scripts, life lessons, and custom collections.
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] p-1 self-start">
          {[
            { id: 'films', label: 'Film Ideas' },
            { id: 'lessons', label: 'Personal Lessons' },
            { id: 'collections', label: 'My Collections' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-all ${
                activeTab === tab.id
                  ? 'mafo-btn-primary'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* ================================================================= */}
      {/* 9.1 FILM IDEAS & CHAPTER WORKSPACE                                */}
      {/* ================================================================= */}
      {activeTab === 'films' && (
        <>
          {!activeStory ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold">Film Stories & Screenplays</h2>
                <button
                  onClick={openNewStoryModal}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl mafo-btn-primary text-sm font-medium"
                >
                  <Plus className="w-4 h-4" />
                  New Story
                </button>
              </div>

              {data.stories.length === 0 ? (
                <EmptyState
                  icon={Feather}
                  title="No film stories created yet"
                  description="Start your first screenplay or story concept with dedicated chapters and a distraction-free manuscript editor."
                  actionLabel="Create Your First Story"
                  onAction={openNewStoryModal}
                />
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {data.stories.map((story) => {
                    const count = data.chapters.filter((c) => c.storyId === story.id).length;
                    return (
                      <div
                        key={story.id}
                        onClick={() => {
                          setActiveStoryId(story.id);
                          setActiveChapterId(null);
                        }}
                        className="cursor-pointer rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] hover:border-[var(--accent)] transition-all overflow-hidden mafo-card flex flex-col justify-between"
                      >
                        <div>
                          {story.coverDataUrl && (
                            <div className="h-36 w-full overflow-hidden bg-[var(--bg-subtle)]">
                              <img
                                src={story.coverDataUrl}
                                alt={story.title}
                                className="w-full h-full object-cover"
                              />
                            </div>
                          )}
                          <div className="p-5 space-y-2">
                            <div className="flex items-start justify-between gap-2">
                              <h3 className="text-base font-bold">{story.title}</h3>
                              <div
                                className="flex items-center gap-1"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  onClick={() => openEditStoryModal(story)}
                                  className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() =>
                                    setConfirmDelete({
                                      type: 'story',
                                      id: story.id,
                                      label: story.title,
                                    })
                                  }
                                  className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-red-500 hover:bg-[var(--bg-subtle)]"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                            {story.genre && (
                              <span className="inline-block text-[11px] px-2 py-0.5 rounded-md bg-[var(--accent-light)] text-[var(--accent)] font-medium">
                                {story.genre}
                              </span>
                            )}
                            {story.description && (
                              <p className="text-xs text-[var(--text-secondary)] line-clamp-2">
                                {story.description}
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="px-5 py-3 border-t border-[var(--border-color)] flex items-center justify-between text-xs text-[var(--text-secondary)]">
                          <span>{count} Chapter(s)</span>
                          <span>Created {formatReadableDate(story.createdAt)}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            /* Dedicated Independent Story Workspace */
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)]">
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => {
                      setActiveStoryId(null);
                      setActiveChapterId(null);
                    }}
                    className="p-2 rounded-xl border border-[var(--border-color)] hover:bg-[var(--bg-subtle)]"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <div>
                    <h2 className="text-lg font-bold">{activeStory.title}</h2>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {activeStory.description || 'Independent Story Manuscript'}
                    </p>
                  </div>
                </div>
                <button
                  onClick={handleCreateChapter}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl mafo-btn-primary text-xs font-semibold self-start sm:self-auto"
                >
                  <Plus className="w-3.5 h-3.5" />
                  New Chapter
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
                {/* Chapter Sidebar */}
                <div className="p-4 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] space-y-2 h-fit">
                  <div className="text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider pb-1">
                    Chapters ({storyChapters.length})
                  </div>
                  {storyChapters.length === 0 ? (
                    <p className="text-xs text-[var(--text-secondary)] py-4">
                      No chapters yet. Click "New Chapter" to begin writing.
                    </p>
                  ) : (
                    storyChapters.map((chap, idx) => {
                      const isSel = activeChapter?.id === chap.id;
                      return (
                        <div
                          key={chap.id}
                          onClick={() => setActiveChapterId(chap.id)}
                          className={`p-2.5 rounded-xl border cursor-pointer flex items-center justify-between gap-2 transition-colors ${
                            isSel
                              ? 'bg-[var(--accent-light)] border-[var(--accent)] text-[var(--accent)] font-semibold'
                              : 'bg-[var(--bg-main)] border-[var(--border-color)] hover:border-[var(--accent)]/50'
                          }`}
                        >
                          <span className="text-xs truncate">{chap.title}</span>
                          <div
                            className="flex items-center gap-0.5 shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              onClick={() => moveChapter(idx, -1)}
                              disabled={idx === 0}
                              className="p-1 rounded hover:bg-[var(--bg-subtle)] disabled:opacity-30"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              onClick={() => moveChapter(idx, 1)}
                              disabled={idx === storyChapters.length - 1}
                              className="p-1 rounded hover:bg-[var(--bg-subtle)] disabled:opacity-30"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                            <button
                              onClick={() =>
                                setConfirmDelete({
                                  type: 'chapter',
                                  id: chap.id,
                                  label: chap.title,
                                })
                              }
                              className="p-1 rounded hover:text-red-500"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Chapter Rich Text Editor */}
                <div className="lg:col-span-3 min-h-[460px]">
                  {activeChapter ? (
                    <RichTextChapterEditor
                      chapter={activeChapter}
                      onSaveChapter={onSaveChapter}
                    />
                  ) : (
                    <EmptyState
                      icon={FileText}
                      title="Create your first chapter"
                      description="Each chapter stays organized inside this story so you can write long-form screenplays cleanly."
                      actionLabel="Add Chapter 1"
                      onAction={handleCreateChapter}
                    />
                  )}
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* ================================================================= */}
      {/* 9.2 PERSONAL LESSONS                                              */}
      {/* ================================================================= */}
      {activeTab === 'lessons' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={lessonSearch}
                  onChange={(e) => setLessonSearch(e.target.value)}
                  placeholder="Search lessons or tags..."
                  className="w-full pl-9 pr-3.5 py-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] text-sm"
                />
              </div>
              <select
                value={lessonCategoryFilter}
                onChange={(e) => setLessonCategoryFilter(e.target.value)}
                className="px-3 py-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] text-sm"
              >
                {lessonCategories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <button
              onClick={openNewLessonModal}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl mafo-btn-primary text-sm font-medium self-start sm:self-auto"
            >
              <Plus className="w-4 h-4" />
              New Lesson
            </button>
          </div>

          {data.lessons.length === 0 ? (
            <EmptyState
              icon={Feather}
              title="No personal lessons recorded yet"
              description="Capture life reflections, hard-earned wisdom, and personal principles you never want to forget."
              actionLabel="Write Your First Lesson"
              onAction={openNewLessonModal}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredLessons.map((les) => (
                <div
                  key={les.id}
                  className="p-5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] mafo-card flex flex-col justify-between space-y-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-md bg-[var(--accent-light)] text-[var(--accent)]">
                        {les.category}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => openEditLessonModal(les)}
                          className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() =>
                            setConfirmDelete({
                              type: 'lesson',
                              id: les.id,
                              label: les.title,
                            })
                          }
                          className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-red-500 hover:bg-[var(--bg-subtle)]"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <h3 className="text-base font-bold">{les.title}</h3>
                    <p className="text-sm text-[var(--text-secondary)] whitespace-pre-line leading-relaxed">
                      {les.content}
                    </p>
                  </div>

                  <div className="pt-2 border-t border-[var(--border-color)] flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
                    <div className="flex flex-wrap gap-1">
                      {(les.tags || []).map((t) => (
                        <span
                          key={t}
                          className="px-2 py-0.5 rounded bg-[var(--bg-subtle)] text-[11px]"
                        >
                          #{t}
                        </span>
                      ))}
                    </div>
                    <span>{formatReadableDate(les.createdAt)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* 9.3 CUSTOM COLLECTIONS — FULLY EDITABLE SECTIONS & ENTRIES        */}
      {/* ================================================================= */}
      {activeTab === 'collections' && (
        <>
          {!activeSection ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-semibold">My Custom Collections</h2>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Create custom sections for Book Notes, Business Ideas, Quotes, Travel, or anything else.
                  </p>
                </div>
                <button
                  onClick={openNewSectionModal}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl mafo-btn-primary text-sm font-medium"
                >
                  <Plus className="w-4 h-4" />
                  Create New Section
                </button>
              </div>

              {sortedSections.length === 0 ? (
                <EmptyState
                  icon={FolderPlus}
                  title="No custom sections created yet"
                  description="Build your own structured spaces with nested folders, checklists, notes, and long-form documents."
                  actionLabel="Create New Section"
                  onAction={openNewSectionModal}
                />
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {sortedSections.map((sec, idx) => {
                    const entryCount = data.customEntries.filter(
                      (e) => e.sectionId === sec.id
                    ).length;
                    return (
                      <div
                        key={sec.id}
                        onClick={() => {
                          setActiveSectionId(sec.id);
                          setActiveFolderId(null);
                          setSectionSearch('');
                        }}
                        className="cursor-pointer p-5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] hover:border-[var(--accent)] transition-all mafo-card flex flex-col justify-between space-y-4"
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2.5">
                              <span
                                className="w-10 h-10 rounded-xl flex items-center justify-center text-lg border"
                                style={{
                                  backgroundColor: `${sec.color || '#10B981'}1A`,
                                  borderColor: `${sec.color || '#10B981'}40`,
                                }}
                              >
                                {sec.icon || '📁'}
                              </span>
                              <h3 className="font-bold text-base">{sec.name}</h3>
                            </div>
                            <div
                              className="flex items-center gap-0.5"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                onClick={() => moveSection(idx, -1)}
                                disabled={idx === 0}
                                className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] disabled:opacity-30"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => moveSection(idx, 1)}
                                disabled={idx === sortedSections.length - 1}
                                className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] disabled:opacity-30"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => openEditSectionModal(sec)}
                                className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() =>
                                  setConfirmDelete({
                                    type: 'section',
                                    id: sec.id,
                                    label: sec.name,
                                  })
                                }
                                className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-red-500 hover:bg-[var(--bg-subtle)]"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                          {sec.description && (
                            <p className="text-xs text-[var(--text-secondary)]">
                              {sec.description}
                            </p>
                          )}
                        </div>
                        <div className="text-xs text-[var(--text-secondary)] pt-2 border-t border-[var(--border-color)]">
                          {entryCount} item(s) inside
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            /* Inside Custom Section Workspace */
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)]">
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => {
                      if (activeFolderId) setActiveFolderId(null);
                      else setActiveSectionId(null);
                    }}
                    className="p-2 rounded-xl border border-[var(--border-color)] hover:bg-[var(--bg-subtle)]"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-lg">{activeSection.icon}</span>
                      <h2 className="text-lg font-bold">{activeSection.name}</h2>
                      {activeFolder && (
                        <span className="text-sm text-[var(--text-secondary)]">
                          / {activeFolder.title}
                        </span>
                      )}
                    </div>
                    {activeSection.description && (
                      <p className="text-xs text-[var(--text-secondary)]">
                        {activeSection.description}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {!activeFolderId && (
                    <button
                      onClick={() => openNewEntryModal('folder')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] text-xs font-semibold hover:border-[var(--accent)]"
                    >
                      <FolderPlus className="w-3.5 h-3.5 text-[var(--accent)]" />
                      Subcategory Folder
                    </button>
                  )}
                  <button
                    onClick={() => openNewEntryModal('note')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl mafo-btn-primary text-xs font-semibold"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Entry
                  </button>
                </div>
              </div>

              {/* Search within section */}
              <div className="relative max-w-sm">
                <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={sectionSearch}
                  onChange={(e) => setSectionSearch(e.target.value)}
                  placeholder={`Search inside ${activeSection.name}...`}
                  className="w-full pl-9 pr-3.5 py-2 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] text-sm"
                />
              </div>

              {sectionEntries.length === 0 ? (
                <EmptyState
                  icon={FileText}
                  title="This workspace is empty"
                  description="Add text notes, long-form documents, nested subcategory folders, or checklists."
                  actionLabel="Add First Entry"
                  onAction={() => openNewEntryModal('note')}
                />
              ) : (
                <div className="space-y-3">
                  {sectionEntries.map((entry, idx) => (
                    <div
                      key={entry.id}
                      onClick={() => {
                        if (entry.type === 'folder') {
                          setActiveFolderId(entry.id);
                          setSectionSearch('');
                        }
                      }}
                      className={`p-4 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] mafo-card ${
                        entry.type === 'folder'
                          ? 'cursor-pointer hover:border-[var(--accent)]'
                          : ''
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1.5 flex-1">
                          <div className="flex items-center gap-2">
                            {entry.type === 'folder' && (
                              <Folder className="w-4 h-4 text-[var(--accent)]" />
                            )}
                            {entry.type === 'checklist' && (
                              <ListChecks className="w-4 h-4 text-[var(--accent)]" />
                            )}
                            {(entry.type === 'note' || entry.type === 'document') && (
                              <FileText className="w-4 h-4 text-[var(--accent)]" />
                            )}
                            <h3 className="text-base font-bold">{entry.title}</h3>
                            <span className="text-[10px] uppercase px-2 py-0.5 rounded bg-[var(--bg-subtle)] text-[var(--text-secondary)]">
                              {entry.type}
                            </span>
                          </div>

                          {entry.content && (
                            <p className="text-sm text-[var(--text-secondary)] whitespace-pre-line">
                              {entry.content}
                            </p>
                          )}

                          {entry.type === 'checklist' &&
                            Array.isArray(entry.checklistItems) && (
                              <div className="space-y-1.5 pt-2">
                                {entry.checklistItems.map((item) => (
                                  <button
                                    key={item.id}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      const updatedItems = entry.checklistItems.map((ci) =>
                                        ci.id === item.id ? { ...ci, done: !ci.done } : ci
                                      );
                                      onSaveCustomEntry({
                                        ...entry,
                                        checklistItems: updatedItems,
                                      });
                                    }}
                                    className="flex items-center gap-2 text-left text-xs w-full"
                                  >
                                    <span
                                      className={`w-4 h-4 rounded border flex items-center justify-center ${
                                        item.done
                                          ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                                          : 'border-[var(--border-color)]'
                                      }`}
                                    >
                                      {item.done && <Check className="w-3 h-3" />}
                                    </span>
                                    <span
                                      className={
                                        item.done
                                          ? 'line-through text-[var(--text-secondary)]'
                                          : ''
                                      }
                                    >
                                      {item.text}
                                    </span>
                                  </button>
                                ))}
                              </div>
                            )}
                        </div>

                        <div
                          className="flex items-center gap-1 shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            onClick={() => moveEntry(idx, -1)}
                            disabled={idx === 0}
                            className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] disabled:opacity-30"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => moveEntry(idx, 1)}
                            disabled={idx === sectionEntries.length - 1}
                            className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] disabled:opacity-30"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => openEditEntryModal(entry)}
                            className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() =>
                              setConfirmDelete({
                                type: 'entry',
                                id: entry.id,
                                label: entry.title,
                              })
                            }
                            className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-red-500 hover:bg-[var(--bg-subtle)]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Story Modal */}
      <Modal
        isOpen={storyModalOpen}
        onClose={() => setStoryModalOpen(false)}
        title={editingStory ? 'Edit Film Story' : 'Create New Film Story'}
      >
        <form onSubmit={handleStorySubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Story Title *</label>
            <input
              type="text"
              required
              value={storyForm.title}
              onChange={(e) => setStoryForm({ ...storyForm, title: e.target.value })}
              placeholder="e.g., The Last Signal"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Short Logline / Description</label>
            <textarea
              rows={2}
              value={storyForm.description}
              onChange={(e) => setStoryForm({ ...storyForm, description: e.target.value })}
              placeholder="A brief synopsis of your film concept..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Genre (Optional)</label>
            <input
              type="text"
              value={storyForm.genre}
              onChange={(e) => setStoryForm({ ...storyForm, genre: e.target.value })}
              placeholder="e.g., Sci-Fi Thriller"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Cover Image (Optional)</label>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleStoryCoverUpload}
              className="text-xs"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setStoryModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-[var(--border-color)] text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl mafo-btn-primary text-sm font-medium"
            >
              Save Story
            </button>
          </div>
        </form>
      </Modal>

      {/* Personal Lesson Modal */}
      <Modal
        isOpen={lessonModalOpen}
        onClose={() => setLessonModalOpen(false)}
        title={editingLesson ? 'Edit Personal Lesson' : 'Record Personal Lesson'}
      >
        <form onSubmit={handleLessonSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Title *</label>
            <input
              type="text"
              required
              value={lessonForm.title}
              onChange={(e) => setLessonForm({ ...lessonForm, title: e.target.value })}
              placeholder="e.g., Why consistency beats intensity"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Main Reflection / Content *</label>
            <textarea
              rows={5}
              required
              value={lessonForm.content}
              onChange={(e) => setLessonForm({ ...lessonForm, content: e.target.value })}
              placeholder="Write your thoughts and lessons learned..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Category</label>
              <input
                type="text"
                value={lessonForm.category}
                onChange={(e) => setLessonForm({ ...lessonForm, category: e.target.value })}
                placeholder="Life / Career / Mindset"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Tags (comma separated)</label>
              <input
                type="text"
                value={lessonForm.tags}
                onChange={(e) => setLessonForm({ ...lessonForm, tags: e.target.value })}
                placeholder="growth, focus, habits"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setLessonModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-[var(--border-color)] text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl mafo-btn-primary text-sm font-medium"
            >
              Save Lesson
            </button>
          </div>
        </form>
      </Modal>

      {/* Create/Edit Custom Section Modal */}
      <Modal
        isOpen={sectionModalOpen}
        onClose={() => setSectionModalOpen(false)}
        title={editingSection ? 'Edit Custom Section' : 'Create New Section'}
      >
        <form onSubmit={handleSectionSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Section Name *</label>
            <input
              type="text"
              required
              value={sectionForm.name}
              onChange={(e) => setSectionForm({ ...sectionForm, name: e.target.value })}
              placeholder="e.g., Book Notes, Business Ideas, Travel Memories"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Description (Optional)</label>
            <input
              type="text"
              value={sectionForm.description}
              onChange={(e) => setSectionForm({ ...sectionForm, description: e.target.value })}
              placeholder="What you will organize inside this section..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1">Icon Emoji</label>
              <input
                type="text"
                value={sectionForm.icon}
                onChange={(e) => setSectionForm({ ...sectionForm, icon: e.target.value })}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">Accent Colour</label>
              <input
                type="color"
                value={sectionForm.color}
                onChange={(e) => setSectionForm({ ...sectionForm, color: e.target.value })}
                className="w-full h-10 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] p-1"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setSectionModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-[var(--border-color)] text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl mafo-btn-primary text-sm font-medium"
            >
              Save Section
            </button>
          </div>
        </form>
      </Modal>

      {/* Create/Edit Custom Entry Modal */}
      <Modal
        isOpen={entryModalOpen}
        onClose={() => setEntryModalOpen(false)}
        title={editingEntry ? 'Edit Entry' : 'Add Entry to Section'}
      >
        <form onSubmit={handleEntrySubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium mb-1">Entry Type</label>
            <select
              value={entryForm.type}
              onChange={(e) => setEntryForm({ ...entryForm, type: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-sm"
            >
              <option value="note">Text Note</option>
              <option value="document">Long-Form Document</option>
              <option value="folder">Nested Subcategory Folder</option>
              <option value="checklist">Checklist</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium mb-1">Title *</label>
            <input
              type="text"
              required
              value={entryForm.title}
              onChange={(e) => setEntryForm({ ...entryForm, title: e.target.value })}
              placeholder="Entry or folder title..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-sm"
            />
          </div>

          {entryForm.type !== 'checklist' && (
            <div>
              <label className="block text-xs font-medium mb-1">
                {entryForm.type === 'folder' ? 'Folder Description' : 'Content'}
              </label>
              <textarea
                rows={entryForm.type === 'document' ? 7 : 3}
                value={entryForm.content}
                onChange={(e) => setEntryForm({ ...entryForm, content: e.target.value })}
                placeholder="Write your notes or ideas here..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-sm"
              />
            </div>
          )}

          {entryForm.type === 'checklist' && (
            <div className="space-y-2">
              <label className="block text-xs font-medium">Checklist Items</label>
              {entryForm.checklistItems.map((ci, idx) => (
                <div key={ci.id} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={ci.text}
                    onChange={(e) => {
                      const updated = [...entryForm.checklistItems];
                      updated[idx] = { ...ci, text: e.target.value };
                      setEntryForm({ ...entryForm, checklistItems: updated });
                    }}
                    placeholder={`Item ${idx + 1}`}
                    className="flex-1 px-3 py-2 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const updated = entryForm.checklistItems.filter((_, i) => i !== idx);
                      setEntryForm({
                        ...entryForm,
                        checklistItems: updated.length
                          ? updated
                          : [{ id: generateId('chk'), text: '', done: false }],
                      });
                    }}
                    className="p-2 text-[var(--text-secondary)] hover:text-red-500"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  setEntryForm({
                    ...entryForm,
                    checklistItems: [
                      ...entryForm.checklistItems,
                      { id: generateId('chk'), text: '', done: false },
                    ],
                  })
                }
                className="text-xs font-semibold text-[var(--accent)] hover:underline"
              >
                + Add Checklist Item
              </button>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEntryModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-[var(--border-color)] text-sm"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl mafo-btn-primary text-sm font-medium"
            >
              Save Entry
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(confirmDelete)}
        title="Confirm Deletion"
        message={`Are you sure you want to delete "${confirmDelete?.label}"?`}
        onConfirm={() => {
          if (confirmDelete.type === 'story') {
            onDeleteStory(confirmDelete.id);
            if (activeStoryId === confirmDelete.id) setActiveStoryId(null);
          } else if (confirmDelete.type === 'chapter') {
            onDeleteChapter(confirmDelete.id);
          } else if (confirmDelete.type === 'lesson') {
            onDeleteLesson(confirmDelete.id);
          } else if (confirmDelete.type === 'section') {
            onDeleteCustomSection(confirmDelete.id);
            if (activeSectionId === confirmDelete.id) setActiveSectionId(null);
          } else if (confirmDelete.type === 'entry') {
            onDeleteCustomEntry(confirmDelete.id);
          }
          setConfirmDelete(null);
        }}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}

// ============================================================================
// 11. GLOBAL SEARCH MODAL
// ============================================================================
function GlobalSearchModal({ isOpen, onClose, data, onNavigate }) {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (isOpen) setQuery('');
  }, [isOpen]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const list = [];

    data.plans.forEach((p) => {
      if (
        p.title.toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q)
      ) {
        list.push({
          id: p.id,
          type: 'Plan / Task',
          title: p.title,
          subtitle: `${p.dueDate} • ${p.category}`,
          nav: 'plans',
        });
      }
    });

    data.subjects.forEach((s) => {
      if (s.name.toLowerCase().includes(q) || (s.topicsCovered || '').toLowerCase().includes(q)) {
        list.push({
          id: s.id,
          type: 'Study Subject',
          title: s.name,
          subtitle: `${s.targetHours}h target`,
          nav: 'studies',
        });
      }
    });

    data.habits.forEach((h) => {
      if (h.name.toLowerCase().includes(q)) {
        list.push({
          id: h.id,
          type: 'Habit',
          title: h.name,
          subtitle: h.frequency,
          nav: 'habits',
        });
      }
    });

    data.movies.forEach((m) => {
      if (
        m.title.toLowerCase().includes(q) ||
        (m.genre || '').toLowerCase().includes(q)
      ) {
        list.push({
          id: m.id,
          type: 'Movie',
          title: m.title,
          subtitle: `${m.status} ${m.releaseYear ? `(${m.releaseYear})` : ''}`,
          nav: 'movies',
        });
      }
    });

    data.stories.forEach((st) => {
      if (st.title.toLowerCase().includes(q) || (st.description || '').toLowerCase().includes(q)) {
        list.push({
          id: st.id,
          type: 'Film Story',
          title: st.title,
          subtitle: st.genre || 'Creative Space',
          nav: 'creative',
        });
      }
    });

    data.chapters.forEach((ch) => {
      if (
        ch.title.toLowerCase().includes(q) ||
        (ch.content || '').toLowerCase().includes(q)
      ) {
        const parentStory = data.stories.find((s) => s.id === ch.storyId);
        list.push({
          id: ch.id,
          type: 'Story Chapter',
          title: ch.title,
          subtitle: parentStory ? `Story: ${parentStory.title}` : 'Chapter',
          nav: 'creative',
        });
      }
    });

    data.lessons.forEach((les) => {
      if (les.title.toLowerCase().includes(q) || les.content.toLowerCase().includes(q)) {
        list.push({
          id: les.id,
          type: 'Personal Lesson',
          title: les.title,
          subtitle: les.category,
          nav: 'creative',
        });
      }
    });

    data.customSections.forEach((sec) => {
      if (sec.name.toLowerCase().includes(q)) {
        list.push({
          id: sec.id,
          type: 'Custom Section',
          title: sec.name,
          subtitle: sec.description || 'My Collections',
          nav: 'creative',
        });
      }
    });

    data.customEntries.forEach((ent) => {
      if (
        ent.title.toLowerCase().includes(q) ||
        (ent.content || '').toLowerCase().includes(q)
      ) {
        const parentSec = data.customSections.find((s) => s.id === ent.sectionId);
        list.push({
          id: ent.id,
          type: 'Collection Entry',
          title: ent.title,
          subtitle: parentSec ? parentSec.name : 'Custom Entry',
          nav: 'creative',
        });
      }
    });

    return list.slice(0, 20);
  }, [query, data]);

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Search Everything in MaFo" maxWidth="max-w-xl">
      <div className="space-y-4">
        <div className="relative">
          <Search className="w-4 h-4 text-[var(--text-secondary)] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search tasks, plans, subjects, movies, chapters, lessons..."
            className="w-full pl-10 pr-4 py-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-sm focus:outline-none focus:border-[var(--accent)]"
          />
        </div>

        {query.trim() === '' ? (
          <p className="text-xs text-[var(--text-secondary)] text-center py-6">
            Type keywords to search across all your MaFo spaces instantly.
          </p>
        ) : results.length === 0 ? (
          <p className="text-sm text-[var(--text-secondary)] text-center py-6">
            No matching items found for "{query}".
          </p>
        ) : (
          <div className="space-y-2 max-h-80 overflow-y-auto">
            {results.map((item) => (
              <button
                key={`${item.type}_${item.id}`}
                onClick={() => {
                  onNavigate(item.nav);
                  onClose();
                }}
                className="w-full text-left p-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] hover:border-[var(--accent)] flex items-center justify-between gap-2 transition-colors"
              >
                <div className="min-w-0">
                  <div className="text-sm font-semibold truncate">{item.title}</div>
                  <div className="text-xs text-[var(--text-secondary)] truncate">
                    {item.subtitle}
                  </div>
                </div>
                <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-[var(--accent-light)] text-[var(--accent)] shrink-0">
                  {item.type}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}

// ============================================================================
// 12. SETTINGS PAGE
// ============================================================================
function SettingsView({
  data,
  onUpdateProfileName,
  onUpdatePreferences,
  onImportData,
  onClearAllData,
  showToast,
}) {
  const [nameInput, setNameInput] = useState(data.profile.name);
  const [studyTargetInput, setStudyTargetInput] = useState(
    data.preferences?.dailyStudyTargetMinutes || 120
  );
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  const handleSaveProfile = (e) => {
    e.preventDefault();
    if (!nameInput.trim()) return;
    onUpdateProfileName(nameInput.trim());
    showToast('Profile name updated.');
  };

  const handleSaveStudyGoal = (e) => {
    e.preventDefault();
    onUpdatePreferences({
      dailyStudyTargetMinutes: Math.max(15, Number(studyTargetInput) || 120),
    });
    showToast('Daily study target updated.');
  };

  const handleExportJSON = () => {
    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `MaFo_Backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Backup exported successfully.');
  };

  const handleImportFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        if (!parsed || typeof parsed !== 'object' || !parsed.profile) {
          showToast('Invalid MaFo backup file.', 'error');
          return;
        }
        onImportData({ ...defaultAppData, ...parsed });
        showToast('Backup restored successfully.');
      } catch {
        showToast('Could not parse backup JSON file.', 'error');
      }
    };
    reader.readAsText(file);
  };

  const approxStorageKB = Math.round(JSON.stringify(data).length / 1024);

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Settings</h1>
        <p className="text-sm text-[var(--text-secondary)]">
          Manage your profile, appearance, Indian timezone preferences, and offline backups.
        </p>
      </div>

      {/* Profile */}
      <div className="p-5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] mafo-card space-y-4">
        <div className="flex items-center gap-2">
          <User className="w-4 h-4 text-[var(--accent)]" />
          <h2 className="text-base font-semibold">Profile</h2>
        </div>
        <form onSubmit={handleSaveProfile} className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            className="flex-1 px-3.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-sm"
            placeholder="Your name"
          />
          <button
            type="submit"
            className="px-5 py-2.5 rounded-xl mafo-btn-primary text-sm font-medium"
          >
            Update Name
          </button>
        </form>
      </div>

      {/* Appearance */}
      <div className="p-5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] mafo-card space-y-4">
        <h2 className="text-base font-semibold">Appearance</h2>
        <div className="grid grid-cols-3 gap-2.5">
          {[
            { id: 'dark', label: 'Obsidian Green', icon: Moon },
            { id: 'light', label: 'Botanical Light', icon: Sun },
            { id: 'system', label: 'System', icon: Monitor },
          ].map((opt) => {
            const Icon = opt.icon;
            const active = (data.preferences?.theme || 'dark') === opt.id;
            return (
              <button
                key={opt.id}
                onClick={() => onUpdatePreferences({ theme: opt.id })}
                className={`p-3.5 rounded-xl border flex flex-col items-center gap-1.5 text-xs font-semibold transition-all ${
                  active
                    ? 'border-[var(--accent)] bg-[var(--accent-light)] text-[var(--accent)]'
                    : 'border-[var(--border-color)] bg-[var(--bg-main)]'
                }`}
              >
                <Icon className="w-4 h-4" />
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Preferences */}
      <div className="p-5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] mafo-card space-y-4">
        <h2 className="text-base font-semibold">Regional & Study Preferences</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)]">
            <span className="text-[var(--text-secondary)] block">Timezone</span>
            <strong className="text-sm">Asia/Kolkata (IST)</strong>
          </div>
          <div className="p-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)]">
            <span className="text-[var(--text-secondary)] block">Clock Format</span>
            <strong className="text-sm">12-Hour (AM/PM)</strong>
          </div>
          <div className="p-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)]">
            <span className="text-[var(--text-secondary)] block">First Day of Week</span>
            <strong className="text-sm">Monday</strong>
          </div>
        </div>

        <form onSubmit={handleSaveStudyGoal} className="flex flex-col sm:flex-row sm:items-end gap-3 pt-2">
          <div className="flex-1">
            <label className="block text-xs font-medium mb-1">
              Daily Study Target (Minutes)
            </label>
            <input
              type="number"
              min="15"
              step="15"
              value={studyTargetInput}
              onChange={(e) => setStudyTargetInput(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)] text-sm"
            />
          </div>
          <button
            type="submit"
            className="px-5 py-2.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] hover:border-[var(--accent)] text-sm font-medium"
          >
            Save Study Target
          </button>
        </form>
      </div>

      {/* Data Management & Storage Info */}
      <div className="p-5 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-color)] mafo-card space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-[var(--accent)]" />
            <h2 className="text-base font-semibold">Data Management & Storage</h2>
          </div>
          <span className="text-xs text-[var(--text-secondary)]">
            Local Storage Used: ~{approxStorageKB} KB
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          <div className="p-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)]">
            <span className="text-[var(--text-secondary)] block">Subjects</span>
            <strong className="text-base">{data.subjects.length}</strong>
          </div>
          <div className="p-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)]">
            <span className="text-[var(--text-secondary)] block">Habits</span>
            <strong className="text-base">{data.habits.length}</strong>
          </div>
          <div className="p-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)]">
            <span className="text-[var(--text-secondary)] block">Movies</span>
            <strong className="text-base">{data.movies.length}</strong>
          </div>
          <div className="p-3 rounded-xl bg-[var(--bg-main)] border border-[var(--border-color)]">
            <span className="text-[var(--text-secondary)] block">Stories & Lessons</span>
            <strong className="text-base">{data.stories.length + data.lessons.length}</strong>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <button
            onClick={handleExportJSON}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl mafo-btn-primary text-xs sm:text-sm font-medium"
          >
            <Download className="w-4 h-4" />
            Export Backup (.JSON)
          </button>

          <label className="cursor-pointer inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] hover:border-[var(--accent)] text-xs sm:text-sm font-medium">
            <Upload className="w-4 h-4 text-[var(--accent)]" />
            Import / Restore Backup
            <input type="file" accept=".json,application/json" onChange={handleImportFile} className="hidden" />
          </label>

          <button
            onClick={() => setConfirmClearOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-red-600/10 text-red-500 hover:bg-red-600/20 text-xs sm:text-sm font-medium ml-auto"
          >
            <Trash2 className="w-4 h-4" />
            Clear All Data
          </button>
        </div>
      </div>

      <ConfirmDialog
        isOpen={confirmClearOpen}
        title="Clear All MaFo Data?"
        message="This will permanently erase all your subjects, habits, plans, movies, posters, stories, and custom collections from this browser. Export a backup first if you wish to keep your records."
        confirmLabel="Erase Everything"
        onConfirm={() => {
          onClearAllData();
          setConfirmClearOpen(false);
        }}
        onCancel={() => setConfirmClearOpen(false)}
      />
    </div>
  );
}

// ============================================================================
// 13. MAIN APPLICATION SHELL
// ============================================================================
export default function App() {
  const [appData, setAppData] = useState(defaultAppData);
  const [isLoaded, setIsLoaded] = useState(false);
  const [activeNav, setActiveNav] = useState('home'); // 'home' | 'studies' | 'habits' | 'plans' | 'movies' | 'creative' | 'settings'
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);
  const [searchModalOpen, setSearchModalOpen] = useState(false);
  const [quickTrigger, setQuickTrigger] = useState(null);
  const [toast, setToast] = useState(null);

  // Live Indian Standard Time Clock (updates every second)
  const [istNow, setIstNow] = useState(() => getISTParts(new Date()));

  useEffect(() => {
    const timer = setInterval(() => {
      setIstNow(getISTParts(new Date()));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Load persisted IndexedDB data on mount
  useEffect(() => {
    let mounted = true;
    StorageAdapter.loadState().then((loaded) => {
      if (mounted) {
        setAppData(loaded);
        setIsLoaded(true);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  // Save state helper
  const updateState = useCallback((updater) => {
    setAppData((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      StorageAdapter.saveState(next);
      return next;
    });
  }, []);

  const showToast = useCallback((message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3000);
  }, []);

  // Theme resolution (Defaulting to Obsidian Black & Dark Green unless explicitly set to light)
  const [systemDark, setSystemDark] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : true
  );

  useEffect(() => {
    if (!window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const listener = (e) => setSystemDark(e.matches);
    mq.addEventListener('change', listener);
    return () => mq.removeEventListener('change', listener);
  }, []);

  const isDark =
    appData.preferences?.theme === 'system'
      ? systemDark
      : appData.preferences?.theme !== 'light';

  // Quick Action router
  const handleQuickAction = (actionId) => {
    if (actionId === 'add-task') {
      setActiveNav('plans');
      setQuickTrigger('add-task');
    } else if (actionId === 'add-habit') {
      setActiveNav('habits');
      setQuickTrigger('add-habit');
    } else if (actionId === 'add-study') {
      setActiveNav('studies');
      setQuickTrigger('add-study');
    } else if (actionId === 'add-movie') {
      setActiveNav('movies');
      setQuickTrigger('add-movie');
    } else if (actionId === 'add-lesson') {
      setActiveNav('creative');
      setQuickTrigger('add-lesson');
    } else if (actionId === 'add-story') {
      setActiveNav('creative');
      setQuickTrigger('add-story');
    }
  };

  // Keyboard shortcut Ctrl/Cmd + K for Global Search
  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchModalOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Obsidian Black & Dark Emerald Green Theme System + Smooth Visual Motion
  const themeVariables = isDark
    ? {
        '--bg-main': '#050706',
        '--bg-subtle': '#0D1310',
        '--bg-card': '#090D0B',
        '--bg-glass': 'rgba(5, 7, 6, 0.82)',
        '--text-primary': '#ECFDF5',
        '--text-secondary': '#8DA399',
        '--text-muted': '#566B61',
        '--border-color': '#16241D',
        '--accent': '#10B981',
        '--accent-light': 'rgba(16, 185, 129, 0.13)',
        '--card-shadow':
          'inset 0 1px 0 0 rgba(52, 211, 153, 0.08), 0 10px 28px -8px rgba(0, 0, 0, 0.75)',
      }
    : {
        '--bg-main': '#F4F8F6',
        '--bg-subtle': '#E8F0EC',
        '--bg-card': '#FFFFFF',
        '--bg-glass': 'rgba(244, 248, 246, 0.85)',
        '--text-primary': '#0B1913',
        '--text-secondary': '#4A6358',
        '--text-muted': '#7D968B',
        '--border-color': '#D3E2DA',
        '--accent': '#059669',
        '--accent-light': '#E6F5EE',
        '--card-shadow':
          '0 1px 2px rgba(6, 78, 59, 0.05), 0 8px 24px -4px rgba(6, 78, 59, 0.06)',
      };

  const sharedDesignStyles = `
    @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@600;700&display=swap');
    body { font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif; margin: 0; background-color: #050706; }
    h1, h2, h3, h4 { font-family: 'Plus Jakarta Sans', 'Inter', sans-serif; }

    @keyframes mafoFadeSlideUp {
      0% { opacity: 0; transform: translateY(10px) scale(0.99); }
      100% { opacity: 1; transform: translateY(0) scale(1); }
    }
    @keyframes mafoPulseAura {
      0%, 100% { opacity: 0.28; transform: scale(1); }
      50% { opacity: 0.45; transform: scale(1.06); }
    }

    .mafo-enter {
      animation: mafoFadeSlideUp 0.36s cubic-bezier(0.22, 1, 0.36, 1) both;
    }
    .mafo-pulse-slow {
      animation: mafoPulseAura 7s ease-in-out infinite;
    }

    .mafo-card {
      box-shadow: var(--card-shadow);
      transition: border-color 0.25s cubic-bezier(0.22, 1, 0.36, 1),
                  transform 0.25s cubic-bezier(0.22, 1, 0.36, 1),
                  box-shadow 0.25s ease,
                  background-color 0.25s ease;
    }
    .mafo-card:hover {
      box-shadow: inset 0 1px 0 0 rgba(52, 211, 153, 0.14), 0 14px 32px -10px rgba(16, 185, 129, 0.16);
    }

    .mafo-btn-primary {
      background: linear-gradient(135deg, #10B981 0%, #059669 50%, #047857 100%);
      background-size: 200% auto;
      color: #FFFFFF;
      box-shadow: inset 0 1px 0 0 rgba(255, 255, 255, 0.22), 0 6px 20px -4px rgba(16, 185, 129, 0.42);
      transition: all 0.24s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .mafo-btn-primary:hover:not(:disabled) {
      background-position: right center;
      transform: translateY(-1px);
      box-shadow: inset 0 1px 0 0 rgba(255, 255, 255, 0.3), 0 10px 26px -4px rgba(16, 185, 129, 0.55);
    }
    .mafo-btn-primary:active:not(:disabled) {
      transform: translateY(0px) scale(0.985);
    }

    .prose-editor h2 { font-size: 1.25rem; font-weight: 700; margin: 0.85rem 0 0.4rem; letter-spacing: -0.01em; }
    .prose-editor p { margin: 0.45rem 0; }
    .prose-editor ul { list-style: disc; padding-left: 1.5rem; margin: 0.45rem 0; }
    .prose-editor ol { list-style: decimal; padding-left: 1.5rem; margin: 0.45rem 0; }
  `;

  if (!isLoaded) {
    return (
      <div
        style={themeVariables}
        className="min-h-screen flex items-center justify-center bg-[var(--bg-main)] text-[var(--text-primary)]"
      >
        <style>{sharedDesignStyles}</style>
        <div className="flex flex-col items-center gap-3 mafo-enter">
          <MaFoLogo size="lg" />
          <span className="text-xs text-[var(--text-secondary)]">Loading your personal space...</span>
        </div>
      </div>
    );
  }

  // First-time Onboarding Gate
  if (!appData.profile?.name) {
    return (
      <div style={themeVariables} className={isDark ? 'dark' : ''}>
        <style>{sharedDesignStyles}</style>
        <OnboardingScreen
          onComplete={(name) => {
            updateState((prev) => ({
              ...prev,
              profile: { name, createdAt: istNow.isoDate },
            }));
          }}
        />
      </div>
    );
  }

  const desktopNavItems = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'studies', label: 'Studies', icon: BookOpen },
    { id: 'habits', label: 'Habits', icon: CheckCircle2 },
    { id: 'plans', label: 'Plans & Calendar', icon: CalendarIcon },
    { id: 'movies', label: 'Movies', icon: Film },
    { id: 'creative', label: 'Creative Space', icon: Feather },
  ];

  const mobileBottomItems = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'studies', label: 'Studies', icon: BookOpen },
    { id: 'plans', label: 'Plans', icon: CalendarIcon },
    { id: 'movies', label: 'Movies', icon: Film },
    { id: 'more', label: 'More', icon: MoreHorizontal },
  ];

  return (
    <div
      style={themeVariables}
      className={`${isDark ? 'dark' : ''} min-h-screen bg-[var(--bg-main)] text-[var(--text-primary)] flex flex-col md:flex-row relative overflow-x-hidden`}
    >
      <style>{sharedDesignStyles}</style>

      {/* Ambient Top-Right Emerald Glow */}
      <div
        className="pointer-events-none fixed -top-32 right-0 w-[520px] h-[360px] rounded-full blur-3xl z-0 mafo-pulse-slow"
        style={{ background: 'radial-gradient(circle, rgba(16, 185, 129, 0.16) 0%, transparent 70%)' }}
      />

      {/* DESKTOP SIDEBAR */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 bg-[var(--bg-card)]/95 backdrop-blur-xl border-r border-[var(--border-color)] z-30">
        <div className="p-5 border-b border-[var(--border-color)] flex items-center justify-between">
          <MaFoLogo />
          <button
            onClick={() => setSearchModalOpen(true)}
            title="Search (Ctrl+K)"
            className="p-2 rounded-xl text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] transition-colors"
          >
            <Search className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {desktopNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveNav(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
                  active
                    ? 'bg-[var(--accent-light)] text-[var(--accent)] font-semibold border border-emerald-500/20'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[var(--border-color)]">
          <button
            onClick={() => setActiveNav('settings')}
            className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
              activeNav === 'settings'
                ? 'bg-[var(--accent-light)] text-[var(--accent)] font-semibold border border-emerald-500/20'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
            }`}
          >
            <SettingsIcon className="w-4 h-4 shrink-0" />
            <span>Settings</span>
          </button>
        </div>
      </aside>

      {/* MAIN CONTENT AREA */}
      <div className="flex-1 md:pl-64 flex flex-col min-h-screen w-full relative z-10">
        {/* TOP HEADER (Greeting + Live IST 12-Hour Clock) */}
        <header
          style={{ backgroundColor: 'var(--bg-glass)' }}
          className="sticky top-0 z-20 backdrop-blur-xl border-b border-[var(--border-color)] px-4 sm:px-6 lg:px-8 py-3.5"
        >
          <div className="max-w-6xl mx-auto flex items-center justify-between gap-3">
            {/* Top-left: Logo on mobile + Dynamic IST Greeting */}
            <div className="min-w-0">
              <div className="md:hidden mb-1">
                <MaFoLogo />
              </div>
              <div className="text-base sm:text-xl font-bold tracking-tight truncate">
                {istNow.greeting}, {appData.profile.name}!
              </div>
              <div className="text-xs text-[var(--text-secondary)] truncate">
                {istNow.readableDate}
              </div>
            </div>

            {/* Top-right: Search trigger + Live 12-Hour Indian Digital Clock */}
            <div className="flex items-center gap-2.5 sm:gap-4 shrink-0">
              <button
                onClick={() => setSearchModalOpen(true)}
                aria-label="Global Search"
                className="p-2.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:text-[var(--accent)] hover:border-[var(--accent)] transition-colors"
              >
                <Search className="w-4 h-4" />
              </button>

              <div className="text-right px-3 py-1.5 rounded-xl bg-[var(--bg-card)] border border-[var(--border-color)] mafo-card">
                <div className="text-sm sm:text-base font-bold tabular-nums tracking-tight text-[var(--accent)]">
                  {istNow.time12}
                </div>
                <div className="text-[10px] font-medium text-[var(--text-secondary)]">
                  IST • Asia/Kolkata
                </div>
              </div>
            </div>
          </div>
        </header>

        {/* PAGE VIEWPORT */}
        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 pb-24 md:pb-10">
          <div key={activeNav} className="max-w-6xl mx-auto mafo-enter">
            {activeNav === 'home' && (
              <DashboardView
                data={appData}
                istNow={istNow}
                onNavigate={(dest) => setActiveNav(dest)}
                onTogglePlanComplete={(planId) => {
                  updateState((prev) => ({
                    ...prev,
                    plans: prev.plans.map((p) =>
                      p.id === planId
                        ? { ...p, status: p.status === 'Completed' ? 'Pending' : 'Completed' }
                        : p
                    ),
                  }));
                }}
                onDeletePlan={(planId) => {
                  updateState((prev) => ({
                    ...prev,
                    plans: prev.plans.filter((p) => p.id !== planId),
                  }));
                  showToast('Task deleted.');
                }}
                onToggleHabitToday={(habitId) => {
                  const today = istNow.isoDate;
                  updateState((prev) => {
                    const currentForHabit = prev.habitLogs?.[habitId] || {};
                    const nextVal = !currentForHabit[today];
                    return {
                      ...prev,
                      habitLogs: {
                        ...prev.habitLogs,
                        [habitId]: { ...currentForHabit, [today]: nextVal },
                      },
                    };
                  });
                }}
                onQuickAction={handleQuickAction}
              />
            )}

            {activeNav === 'studies' && (
              <StudiesView
                data={appData}
                todayISO={istNow.isoDate}
                externalTrigger={quickTrigger}
                onClearTrigger={() => setQuickTrigger(null)}
                onSaveSubject={(subj) => {
                  updateState((prev) => {
                    const exists = prev.subjects.some((s) => s.id === subj.id);
                    return {
                      ...prev,
                      subjects: exists
                        ? prev.subjects.map((s) => (s.id === subj.id ? subj : s))
                        : [...prev.subjects, subj],
                    };
                  });
                  showToast('Subject saved.');
                }}
                onDeleteSubject={(id) => {
                  updateState((prev) => ({
                    ...prev,
                    subjects: prev.subjects.filter((s) => s.id !== id),
                    studySessions: prev.studySessions.filter((sess) => sess.subjectId !== id),
                  }));
                  showToast('Subject deleted.');
                }}
                onSaveSession={(sess) => {
                  updateState((prev) => {
                    const exists = prev.studySessions.some((s) => s.id === sess.id);
                    return {
                      ...prev,
                      studySessions: exists
                        ? prev.studySessions.map((s) => (s.id === sess.id ? sess : s))
                        : [...prev.studySessions, sess],
                    };
                  });
                  showToast('Study session saved.');
                }}
                onDeleteSession={(id) => {
                  updateState((prev) => ({
                    ...prev,
                    studySessions: prev.studySessions.filter((s) => s.id !== id),
                  }));
                  showToast('Study session removed.');
                }}
              />
            )}

            {activeNav === 'habits' && (
              <HabitsView
                data={appData}
                todayISO={istNow.isoDate}
                externalTrigger={quickTrigger}
                onClearTrigger={() => setQuickTrigger(null)}
                onSaveHabit={(habit) => {
                  updateState((prev) => {
                    const exists = prev.habits.some((h) => h.id === habit.id);
                    return {
                      ...prev,
                      habits: exists
                        ? prev.habits.map((h) => (h.id === habit.id ? habit : h))
                        : [...prev.habits, habit],
                    };
                  });
                  showToast('Habit saved.');
                }}
                onDeleteHabit={(id) => {
                  updateState((prev) => {
                    const nextLogs = { ...prev.habitLogs };
                    delete nextLogs[id];
                    return {
                      ...prev,
                      habits: prev.habits.filter((h) => h.id !== id),
                      habitLogs: nextLogs,
                    };
                  });
                  showToast('Habit deleted.');
                }}
                onToggleHabitDate={(habitId, dateISO) => {
                  updateState((prev) => {
                    const cur = prev.habitLogs?.[habitId] || {};
                    return {
                      ...prev,
                      habitLogs: {
                        ...prev.habitLogs,
                        [habitId]: { ...cur, [dateISO]: !cur[dateISO] },
                      },
                    };
                  });
                }}
              />
            )}

            {activeNav === 'plans' && (
              <PlansCalendarView
                data={appData}
                todayISO={istNow.isoDate}
                externalTrigger={quickTrigger}
                onClearTrigger={() => setQuickTrigger(null)}
                onSavePlan={(plan) => {
                  updateState((prev) => {
                    const exists = prev.plans.some((p) => p.id === plan.id);
                    return {
                      ...prev,
                      plans: exists
                        ? prev.plans.map((p) => (p.id === plan.id ? plan : p))
                        : [...prev.plans, plan],
                    };
                  });
                  showToast('Plan saved.');
                }}
                onDeletePlan={(id) => {
                  updateState((prev) => ({
                    ...prev,
                    plans: prev.plans.filter((p) => p.id !== id),
                  }));
                  showToast('Plan deleted.');
                }}
                onTogglePlanComplete={(id) => {
                  updateState((prev) => ({
                    ...prev,
                    plans: prev.plans.map((p) =>
                      p.id === id
                        ? { ...p, status: p.status === 'Completed' ? 'Pending' : 'Completed' }
                        : p
                    ),
                  }));
                }}
              />
            )}

            {activeNav === 'movies' && (
              <MoviesView
                data={appData}
                externalTrigger={quickTrigger}
                onClearTrigger={() => setQuickTrigger(null)}
                onSaveMovie={(movie) => {
                  updateState((prev) => {
                    const exists = prev.movies.some((m) => m.id === movie.id);
                    return {
                      ...prev,
                      movies: exists
                        ? prev.movies.map((m) => (m.id === movie.id ? movie : m))
                        : [movie, ...prev.movies],
                    };
                  });
                  showToast('Movie saved to watchlist.');
                }}
                onDeleteMovie={(id) => {
                  updateState((prev) => ({
                    ...prev,
                    movies: prev.movies.filter((m) => m.id !== id),
                  }));
                  showToast('Movie removed.');
                }}
              />
            )}

            {activeNav === 'creative' && (
              <CreativeSpaceView
                data={appData}
                todayISO={istNow.isoDate}
                externalTrigger={quickTrigger}
                onClearTrigger={() => setQuickTrigger(null)}
                onSaveStory={(story) => {
                  updateState((prev) => {
                    const exists = prev.stories.some((s) => s.id === story.id);
                    return {
                      ...prev,
                      stories: exists
                        ? prev.stories.map((s) => (s.id === story.id ? story : s))
                        : [story, ...prev.stories],
                    };
                  });
                  showToast('Story saved.');
                }}
                onDeleteStory={(id) => {
                  updateState((prev) => ({
                    ...prev,
                    stories: prev.stories.filter((s) => s.id !== id),
                    chapters: prev.chapters.filter((c) => c.storyId !== id),
                  }));
                  showToast('Story deleted.');
                }}
                onSaveChapter={(chap) => {
                  updateState((prev) => {
                    const exists = prev.chapters.some((c) => c.id === chap.id);
                    return {
                      ...prev,
                      chapters: exists
                        ? prev.chapters.map((c) => (c.id === chap.id ? chap : c))
                        : [...prev.chapters, chap],
                    };
                  });
                }}
                onDeleteChapter={(id) => {
                  updateState((prev) => ({
                    ...prev,
                    chapters: prev.chapters.filter((c) => c.id !== id),
                  }));
                  showToast('Chapter deleted.');
                }}
                onReorderChapters={(storyId, reorderedChaps) => {
                  updateState((prev) => ({
                    ...prev,
                    chapters: [
                      ...prev.chapters.filter((c) => c.storyId !== storyId),
                      ...reorderedChaps,
                    ],
                  }));
                }}
                onSaveLesson={(lesson) => {
                  updateState((prev) => {
                    const exists = prev.lessons.some((l) => l.id === lesson.id);
                    return {
                      ...prev,
                      lessons: exists
                        ? prev.lessons.map((l) => (l.id === lesson.id ? lesson : l))
                        : [lesson, ...prev.lessons],
                    };
                  });
                  showToast('Lesson saved.');
                }}
                onDeleteLesson={(id) => {
                  updateState((prev) => ({
                    ...prev,
                    lessons: prev.lessons.filter((l) => l.id !== id),
                  }));
                  showToast('Lesson deleted.');
                }}
                onSaveCustomSection={(sec) => {
                  updateState((prev) => {
                    const exists = prev.customSections.some((s) => s.id === sec.id);
                    return {
                      ...prev,
                      customSections: exists
                        ? prev.customSections.map((s) => (s.id === sec.id ? sec : s))
                        : [...prev.customSections, sec],
                    };
                  });
                  showToast('Custom section saved.');
                }}
                onDeleteCustomSection={(id) => {
                  updateState((prev) => ({
                    ...prev,
                    customSections: prev.customSections.filter((s) => s.id !== id),
                    customEntries: prev.customEntries.filter((e) => e.sectionId !== id),
                  }));
                  showToast('Section deleted.');
                }}
                onReorderCustomSections={(reordered) => {
                  updateState((prev) => ({ ...prev, customSections: reordered }));
                }}
                onSaveCustomEntry={(entry) => {
                  updateState((prev) => {
                    const exists = prev.customEntries.some((e) => e.id === entry.id);
                    return {
                      ...prev,
                      customEntries: exists
                        ? prev.customEntries.map((e) => (e.id === entry.id ? entry : e))
                        : [...prev.customEntries, entry],
                    };
                  });
                  showToast('Entry saved.');
                }}
                onDeleteCustomEntry={(id) => {
                  updateState((prev) => ({
                    ...prev,
                    customEntries: prev.customEntries.filter(
                      (e) => e.id !== id && e.parentId !== id
                    ),
                  }));
                  showToast('Entry deleted.');
                }}
                onReorderCustomEntries={(reorderedSubset) => {
                  updateState((prev) => {
                    const ids = new Set(reorderedSubset.map((r) => r.id));
                    return {
                      ...prev,
                      customEntries: [
                        ...prev.customEntries.filter((e) => !ids.has(e.id)),
                        ...reorderedSubset,
                      ],
                    };
                  });
                }}
              />
            )}

            {activeNav === 'settings' && (
              <SettingsView
                data={appData}
                showToast={showToast}
                onUpdateProfileName={(name) =>
                  updateState((prev) => ({
                    ...prev,
                    profile: { ...prev.profile, name },
                  }))
                }
                onUpdatePreferences={(prefs) =>
                  updateState((prev) => ({
                    ...prev,
                    preferences: { ...prev.preferences, ...prefs },
                  }))
                }
                onImportData={(imported) => {
                  updateState(imported);
                }}
                onClearAllData={async () => {
                  await StorageAdapter.clearAll();
                  setAppData({ ...defaultAppData });
                  setActiveNav('home');
                }}
              />
            )}
          </div>
        </main>
      </div>

      {/* MOBILE BOTTOM NAVIGATION (5 Primary Destinations) */}
      <nav
        style={{ backgroundColor: 'var(--bg-glass)' }}
        className="md:hidden fixed bottom-0 inset-x-0 z-30 backdrop-blur-xl border-t border-[var(--border-color)] flex items-center justify-around py-1.5 px-1"
      >
        {mobileBottomItems.map((item) => {
          const Icon = item.icon;
          const isMoreActive =
            item.id === 'more' &&
            (activeNav === 'habits' || activeNav === 'creative' || activeNav === 'settings');
          const active = activeNav === item.id || isMoreActive;

          return (
            <button
              key={item.id}
              onClick={() => {
                if (item.id === 'more') {
                  setMoreSheetOpen(true);
                } else {
                  setActiveNav(item.id);
                  setMoreSheetOpen(false);
                }
              }}
              className={`flex flex-col items-center justify-center py-1.5 px-2 rounded-xl min-w-[60px] transition-colors ${
                active ? 'text-[var(--accent)] font-semibold' : 'text-[var(--text-secondary)]'
              }`}
            >
              <Icon className="w-5 h-5 mb-0.5" />
              <span className="text-[11px]">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* MOBILE "MORE" DRAWER (Habits, Creative Space, Settings) */}
      <Modal
        isOpen={moreSheetOpen}
        onClose={() => setMoreSheetOpen(false)}
        title="More Spaces"
        maxWidth="max-w-sm"
      >
        <div className="space-y-2">
          {[
            {
              id: 'habits',
              label: 'Habits Tracker',
              desc: 'Daily habits & streaks',
              icon: CheckCircle2,
            },
            {
              id: 'creative',
              label: 'Creative Space',
              desc: 'Film stories, lessons & collections',
              icon: Feather,
            },
            {
              id: 'settings',
              label: 'Settings',
              desc: 'Profile, theme & backups',
              icon: SettingsIcon,
            },
          ].map((dest) => {
            const Icon = dest.icon;
            return (
              <button
                key={dest.id}
                onClick={() => {
                  setActiveNav(dest.id);
                  setMoreSheetOpen(false);
                }}
                className="w-full p-3.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-main)] hover:border-[var(--accent)] flex items-center gap-3.5 text-left transition-colors"
              >
                <div className="w-10 h-10 rounded-xl bg-[var(--accent-light)] text-[var(--accent)] flex items-center justify-center shrink-0">
                  <Icon className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-sm font-semibold">{dest.label}</div>
                  <div className="text-xs text-[var(--text-secondary)]">{dest.desc}</div>
                </div>
              </button>
            );
          })}
        </div>
      </Modal>

      {/* GLOBAL SEARCH MODAL */}
      <GlobalSearchModal
        isOpen={searchModalOpen}
        onClose={() => setSearchModalOpen(false)}
        data={appData}
        onNavigate={(dest) => setActiveNav(dest)}
      />

      {/* TOAST NOTIFICATION */}
      {toast && (
        <div className="fixed bottom-20 md:bottom-6 right-4 sm:right-6 z-50 px-4 py-3 rounded-xl bg-[#050706] border border-emerald-500/35 text-[#ECFDF5] text-xs sm:text-sm font-medium shadow-2xl flex items-center gap-2 mafo-enter">
          <span className="w-2 h-2 rounded-full bg-[#10B981]" />
          {toast.message}
        </div>
      )}
    </div>
  );
}