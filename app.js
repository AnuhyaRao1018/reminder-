/**
 * app.js - Main Application Coordinator & Controller
 */

// Configure PDF.js Worker
if (typeof pdfjsLib !== 'undefined') {
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.4.120/pdf.worker.min.js';
}

// Global Application State
const state = {
  user: null,
  documents: [],
  events: [],
  reminders: [],
  currentView: 'dashboard',
  currentDate: new Date(2026, 5, 8), // Current system date: June 8, 2026 (0-indexed month 5 is June)
  calendarDate: new Date(2026, 5, 8), // Pointer for calendar navigation
  
  // Temporary wizard state
  wizard: {
    almanacFile: null,
    almanacName: '',
    academicYear: '2026-27',
    holidayFile: null,
    holidayName: ''
  }
};

// ==================== INITIALIZATION ====================
document.addEventListener('DOMContentLoaded', async () => {
  setupNavigation();
  setupEventListeners();
  setupDragAndDrop();
  
  // Load database state
  await checkAppState();
});

/**
 * Checks if documents and profile exist.
 * If yes, starts dashboard. If no, starts setup wizard.
 */
async function checkAppState() {
  try {
    state.user = await AcademicDB.getProfile();
    state.documents = await AcademicDB.getAllDocuments();
    state.events = await AcademicDB.getAllEvents();
    state.reminders = await AcademicDB.getReminders();

    // Check if master documents are missing
    const hasAlmanac = state.documents.some(d => d.id === 'almanac');
    const hasHolidays = state.documents.some(d => d.id === 'holidays');

    if (!state.user || !hasAlmanac || !hasHolidays) {
      // Show setup wizard
      showSetupWizard(true);
    } else {
      // Hide setup wizard & start dashboard
      showSetupWizard(false);
      updateUserSidebar();
      renderDashboard();
      checkAcademicYearRollover();
    }
  } catch (error) {
    console.error('Failed to initialize application state:', error);
    showSetupWizard(true);
  }
}

// ==================== NAVIGATION & VIEWS ====================
function setupNavigation() {
  const navItems = document.querySelectorAll('.nav-item');
  const sections = document.querySelectorAll('.view-section');

  navItems.forEach(item => {
    item.addEventListener('click', (e) => {
      e.preventDefault();
      
      const targetView = item.getAttribute('data-view');
      state.currentView = targetView;
      
      // Update sidebar active status
      navItems.forEach(n => n.classList.remove('active'));
      item.classList.add('active');
      
      // Toggle view sections
      sections.forEach(s => s.classList.remove('active'));
      const activeSection = document.getElementById(`view-${targetView}`);
      if (activeSection) {
        activeSection.classList.add('active');
      }

      // Update Header title dynamically
      const titleEl = document.getElementById('page-title');
      const subtitleEl = document.getElementById('page-subtitle');
      
      if (targetView === 'dashboard') {
        titleEl.textContent = 'Dashboard';
        subtitleEl.textContent = `Welcome back, ${state.user ? state.user.name : 'Student'}. Academic Assistant is ready.`;
        renderDashboard();
      } else if (targetView === 'documents') {
        titleEl.textContent = 'Academic Documents';
        subtitleEl.textContent = 'Manage your academic calendars, timetables and PDFs.';
        renderDocumentsView();
      } else if (targetView === 'calendar-events') {
        titleEl.textContent = 'Calendar & Extracted Events';
        subtitleEl.textContent = 'Browse all deadlines, exams, and holidays parsed from documents.';
        renderEventsListView();
      } else if (targetView === 'settings') {
        titleEl.textContent = 'Settings';
        subtitleEl.textContent = 'Personalize your profile and system configurations.';
        renderSettingsView();
      }
    });
  });

  // DB Clear Button
  document.getElementById('clear-db-btn').addEventListener('click', async () => {
    if (confirm('Are you sure you want to reset all data? This will clear all documents, profile information, and parsed events, and take you back to the setup wizard.')) {
      await AcademicDB.clearAllData();
      window.location.reload();
    }
  });
}

function showSetupWizard(show) {
  const wizardOverlay = document.getElementById('setup-wizard-overlay');
  const appLayout = document.getElementById('app-layout');
  
  if (show) {
    wizardOverlay.style.display = 'flex';
    appLayout.style.display = 'none';
    showWizardStep(1);
  } else {
    wizardOverlay.style.display = 'none';
    appLayout.style.display = 'flex';
  }
}

function showWizardStep(step) {
  // Hide all steps
  document.querySelectorAll('.wizard-step-content').forEach(s => s.classList.remove('active'));
  document.querySelectorAll('.wizard-step-dot').forEach(d => {
    d.classList.remove('active');
    d.classList.remove('completed');
  });

  // Activate content
  document.getElementById(`step-${step}-content`).classList.add('active');
  
  // Set progress dots
  for (let i = 1; i <= 3; i++) {
    const dot = document.getElementById(`dot-${i}`);
    if (i < step) {
      dot.classList.add('completed');
    } else if (i === step) {
      dot.classList.add('active');
    }
  }
}

function updateUserSidebar() {
  if (state.user) {
    document.getElementById('sidebar-username').textContent = state.user.name;
    document.getElementById('sidebar-dept').textContent = `${state.user.department} Department`;
    document.getElementById('sidebar-avatar').textContent = state.user.name.charAt(0).toUpperCase();
    
    // Header badge
    const almanac = state.documents.find(d => d.id === 'almanac');
    if (almanac) {
      document.getElementById('academic-year-badge').textContent = `Year: ${almanac.academicYear || '2026-27'}`;
    }
  }
}

// ==================== WIZARD LOGIC & UPLOADS ====================
function setupDragAndDrop() {
  // Setup drops for Almanac step
  configureDropzone(
    document.getElementById('almanac-dropzone'),
    document.getElementById('wizard-almanac-file'),
    (file) => handleWizardFileSelected(file, 'almanac')
  );

  // Setup drops for Holidays step
  configureDropzone(
    document.getElementById('holiday-dropzone'),
    document.getElementById('wizard-holiday-file'),
    (file) => handleWizardFileSelected(file, 'holidays')
  );
}

function configureDropzone(dropzone, fileInput, callback) {
  // Click dropzone to open input
  dropzone.addEventListener('click', () => fileInput.click());
  
  fileInput.addEventListener('change', (e) => {
    if (e.target.files.length > 0) {
      callback(e.target.files[0]);
    }
  });

  // Drag over effects
  dropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropzone.classList.add('dragover');
  });

  dropzone.addEventListener('dragleave', () => {
    dropzone.classList.remove('dragover');
  });

  dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('dragover');
    if (e.dataTransfer.files.length > 0) {
      callback(e.dataTransfer.files[0]);
    }
  });
}

function handleWizardFileSelected(file, type) {
  if (type === 'almanac') {
    state.wizard.almanacFile = file;
    state.wizard.almanacName = file.name;
    
    // Update dropzone UI
    const textEl = document.querySelector('#almanac-dropzone .upload-text');
    const hintEl = document.querySelector('#almanac-dropzone .upload-hint');
    const iconEl = document.querySelector('#almanac-dropzone .upload-icon');
    const successEl = document.getElementById('almanac-success');
    
    textEl.style.display = 'none';
    hintEl.style.display = 'none';
    iconEl.style.display = 'none';
    successEl.style.display = 'flex';
    successEl.querySelector('.uploaded-filename').textContent = file.name;
    
    // Enable step 1 continue button
    document.getElementById('wizard-next-1').removeAttribute('disabled');
  } else if (type === 'holidays') {
    state.wizard.holidayFile = file;
    state.wizard.holidayName = file.name;
    
    // Update dropzone UI
    const textEl = document.querySelector('#holiday-dropzone .upload-text');
    const hintEl = document.querySelector('#holiday-dropzone .upload-hint');
    const iconEl = document.querySelector('#holiday-dropzone .upload-icon');
    const successEl = document.getElementById('holiday-success');
    
    textEl.style.display = 'none';
    hintEl.style.display = 'none';
    iconEl.style.display = 'none';
    successEl.style.display = 'flex';
    successEl.querySelector('.uploaded-filename').textContent = file.name;
    
    // Enable step 2 continue button
    document.getElementById('wizard-next-2').removeAttribute('disabled');
  }
}

function setupEventListeners() {
  // Wizard flow
  document.getElementById('wizard-next-1').addEventListener('click', () => {
    state.wizard.academicYear = document.getElementById('wizard-academic-year').value;
    showWizardStep(2);
  });
  
  document.getElementById('wizard-prev-2').addEventListener('click', () => showWizardStep(1));
  
  document.getElementById('wizard-next-2').addEventListener('click', () => showWizardStep(3));
  
  document.getElementById('wizard-prev-3').addEventListener('click', () => showWizardStep(2));
  
  document.getElementById('wizard-finish').addEventListener('click', async () => {
    const name = document.getElementById('wizard-username').value.trim() || 'Tanuja';
    const email = document.getElementById('wizard-email').value.trim() || 'tanuja@kitsw.edu.in';
    const department = document.getElementById('wizard-department').value;
    
    if (!name) {
      alert('Please enter your name');
      return;
    }

    // Show loading indicator on button
    const btn = document.getElementById('wizard-finish');
    const oldText = btn.textContent;
    btn.textContent = 'Processing files...';
    btn.disabled = true;

    try {
      // 1. Save User Profile
      state.user = { name, email, department };
      await AcademicDB.saveProfile(state.user);

      // 2. Process and Save Almanac
      const almanacDoc = {
        id: 'almanac',
        type: 'almanac',
        fileName: state.wizard.almanacName,
        fileBlob: state.wizard.almanacFile,
        uploadDate: new Date().toISOString(),
        academicYear: state.wizard.academicYear
      };
      await AcademicDB.saveDocument(almanacDoc);
      
      const almanacEvents = await PDFHelper.extractEvents(
        state.wizard.almanacFile, 
        'almanac', 
        state.wizard.academicYear
      );
      await AcademicDB.saveEvents(almanacEvents);

      // 3. Process and Save Holidays
      const holidayDoc = {
        id: 'holidays',
        type: 'holidays',
        fileName: state.wizard.holidayName,
        fileBlob: state.wizard.holidayFile,
        uploadDate: new Date().toISOString(),
        academicYear: state.wizard.academicYear
      };
      await AcademicDB.saveDocument(holidayDoc);
      
      const holidayEvents = await PDFHelper.extractEvents(
        state.wizard.holidayFile, 
        'holidays', 
        state.wizard.academicYear
      );
      await AcademicDB.saveEvents(holidayEvents);

      // Reload state
      state.documents = await AcademicDB.getAllDocuments();
      state.events = await AcademicDB.getAllEvents();

      // Complete wizard
      showSetupWizard(false);
      updateUserSidebar();
      renderDashboard();
      
      // Trigger success message log in reminders
      await AcademicDB.addReminder({
        title: 'Academic Assistant Activated',
        message: 'Master Almanac and Holiday Calendar parsed and active.',
        timestamp: new Date().toISOString()
      });
    } catch (err) {
      console.error(err);
      alert('An error occurred during file extraction: ' + err.message);
    } finally {
      btn.textContent = oldText;
      btn.disabled = false;
    }
  });

  // Calendar prev/next navigation
  document.getElementById('cal-prev-btn').addEventListener('click', () => {
    state.calendarDate.setMonth(state.calendarDate.getMonth() - 1);
    renderCalendar();
  });
  
  document.getElementById('cal-next-btn').addEventListener('click', () => {
    state.calendarDate.setMonth(state.calendarDate.getMonth() + 1);
    renderCalendar();
  });

  // Close modals buttons
  setupModalDismissals();
  
  // Document replacements listeners
  setupDocumentManagementListeners();
}

function setupModalDismissals() {
  const modalClosers = [
    { id: 'close-almanac-modal', modal: 'almanac-warning-modal' },
    { id: 'cancel-almanac-replace', modal: 'almanac-warning-modal' },
    { id: 'close-holiday-modal', modal: 'holiday-confirm-modal' },
    { id: 'cancel-holiday-replace', modal: 'holiday-confirm-modal' },
    { id: 'close-year-modal', modal: 'academic-year-prompt-modal' },
    { id: 'snooze-year-update', modal: 'academic-year-prompt-modal' },
    { id: 'close-timetable-modal', modal: 'upload-timetable-modal' },
    { id: 'cancel-timetable-upload', modal: 'upload-timetable-modal' },
    { id: 'close-day-events-modal', modal: 'day-events-modal' },
    { id: 'close-day-events-btn', modal: 'day-events-modal' }
  ];

  modalClosers.forEach(closer => {
    const el = document.getElementById(closer.id);
    if (el) {
      el.addEventListener('click', () => {
        document.getElementById(closer.modal).classList.remove('active');
      });
    }
  });
}

// ==================== DASHBOARD RENDERING ====================
function renderDashboard() {
  // Update stats
  updateStats();
  
  // Render calendar
  renderCalendar();
  
  // Render upcoming milestones list
  renderUpcomingEvents();
}

function updateStats() {
  // 1. Find days left for next event
  const todayStr = state.currentDate.toISOString().split('T')[0];
  const futureEvents = state.events
    .filter(e => e.date >= todayStr)
    .sort((a, b) => a.date.localeCompare(b.date));
  
  const daysLeftEl = document.getElementById('stat-days-left');
  if (futureEvents.length > 0) {
    const nextEvDate = new Date(futureEvents[0].date);
    const diffTime = Math.abs(nextEvDate - state.currentDate);
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    daysLeftEl.textContent = diffDays === 0 ? 'Today' : `${diffDays}d`;
  } else {
    daysLeftEl.textContent = '--';
  }

  // 2. Active documents stats
  const activeCount = state.documents.filter(d => d.id === 'almanac' || d.id === 'holidays').length;
  document.getElementById('stat-active-docs').textContent = `${activeCount} / 2`;

  // 3. Timetable count
  const timetables = state.documents.filter(d => d.type === 'timetable');
  document.getElementById('stat-exam-count').textContent = timetables.length;
}

function renderCalendar() {
  const container = document.getElementById('calendar-days-container');
  const monthYearEl = document.getElementById('calendar-month-year');
  container.innerHTML = '';

  const year = state.calendarDate.getFullYear();
  const month = state.calendarDate.getMonth();
  
  // Month string name
  const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  monthYearEl.textContent = `${monthNames[month]} ${year}`;

  // First day of current month
  const firstDayIndex = new Date(year, month, 1).getDay();
  // Total days in current month
  const totalDays = new Date(year, month + 1, 0).getDate();
  // Total days in previous month
  const prevTotalDays = new Date(year, month, 0).getDate();

  // Load index of events grouped by date for fast access
  const eventsByDate = {};
  state.events.forEach(event => {
    if (!eventsByDate[event.date]) {
      eventsByDate[event.date] = [];
    }
    eventsByDate[event.date].push(event);
  });

  // Render days of previous month
  for (let x = firstDayIndex; x > 0; x--) {
    const prevDay = prevTotalDays - x + 1;
    const prevDateObj = new Date(year, month - 1, prevDay);
    const dateStr = prevDateObj.toISOString().split('T')[0];
    
    const dayCell = createCalendarDayCell(prevDay, true, dateStr, eventsByDate[dateStr]);
    container.appendChild(dayCell);
  }

  // Render current month days
  for (let i = 1; i <= totalDays; i++) {
    const dateObj = new Date(year, month, i);
    const dateStr = dateObj.toISOString().split('T')[0];
    
    const isToday = year === state.currentDate.getFullYear() && 
                    month === state.currentDate.getMonth() && 
                    i === state.currentDate.getDate();

    const dayCell = createCalendarDayCell(i, false, dateStr, eventsByDate[dateStr], isToday);
    container.appendChild(dayCell);
  }

  // Render next month days to complete grid (standard 42 slots, 6 rows)
  const remainingSlots = 42 - (firstDayIndex + totalDays);
  for (let j = 1; j <= remainingSlots; j++) {
    const nextDateObj = new Date(year, month + 1, j);
    const dateStr = nextDateObj.toISOString().split('T')[0];
    
    const dayCell = createCalendarDayCell(j, true, dateStr, eventsByDate[dateStr]);
    container.appendChild(dayCell);
  }
}

function createCalendarDayCell(dayNum, isOtherMonth, dateStr, dayEvents = [], isToday = false) {
  const cell = document.createElement('div');
  cell.className = 'calendar-day-cell';
  if (isOtherMonth) cell.classList.add('other-month');
  if (isToday) cell.classList.add('today');

  const numberSpan = document.createElement('span');
  numberSpan.className = 'calendar-day-number';
  numberSpan.textContent = dayNum;
  cell.appendChild(numberSpan);

  // Event dots
  if (dayEvents.length > 0) {
    const dotsContainer = document.createElement('div');
    dotsContainer.className = 'calendar-event-dots';
    
    // Group categories to prevent repeating dots of the same category
    const categories = [...new Set(dayEvents.map(e => e.type))];
    categories.forEach(cat => {
      const dot = document.createElement('div');
      dot.className = `event-dot ${cat}`;
      dotsContainer.appendChild(dot);
    });
    
    cell.appendChild(dotsContainer);
  }

  // Cell click handler
  cell.addEventListener('click', () => {
    showDayEventsDetail(dateStr, dayEvents);
  });

  return cell;
}

function showDayEventsDetail(dateStr, dayEvents) {
  const modal = document.getElementById('day-events-modal');
  const titleEl = document.getElementById('day-events-modal-title');
  const bodyEl = document.getElementById('day-events-modal-body');
  
  // Format Title Date
  const parsedDate = new Date(dateStr);
  const options = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
  titleEl.textContent = parsedDate.toLocaleDateString('en-US', options);

  bodyEl.innerHTML = '';
  if (dayEvents.length === 0) {
    bodyEl.innerHTML = '<div class="empty-state">No scheduled academic items or holidays for this day.</div>';
  } else {
    dayEvents.forEach(e => {
      const evItem = document.createElement('div');
      evItem.className = 'event-list-item';
      evItem.style.marginBottom = '10px';
      
      const badgeClass = e.type || 'academic';
      const label = e.type === 'academic' ? 'Academic' : e.type === 'holiday' ? 'Holiday' : 'Exam';
      
      evItem.innerHTML = `
        <div class="event-item-info">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <span class="event-item-title">${e.title}</span>
            <span class="event-badge ${badgeClass}">${label}</span>
          </div>
          <p class="event-item-details" style="margin-top: 4px;">${e.details || ''}</p>
          ${e.time ? `<div class="event-item-meta"><span>🕒 ${e.time}</span>${e.location ? `<span>📍 ${e.location}</span>` : ''}</div>` : ''}
          <div class="event-item-meta" style="font-size: 0.7rem; color: var(--text-muted); opacity: 0.8; margin-top: 4px;">
            Source: ${e.documentName || 'Master Calendar'}
          </div>
        </div>
      `;
      bodyEl.appendChild(evItem);
    });
  }
  
  modal.classList.add('active');
}

function renderUpcomingEvents() {
  const container = document.getElementById('upcoming-events-container');
  container.innerHTML = '';

  const todayStr = state.currentDate.toISOString().split('T')[0];
  const futureEvents = state.events
    .filter(e => e.date >= todayStr)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, 8); // Display next 8 events

  if (futureEvents.length === 0) {
    container.innerHTML = '<div class="empty-state">No upcoming academic milestones or exams scheduled.</div>';
    return;
  }

  const monthShortNames = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

  futureEvents.forEach(e => {
    const dateObj = new Date(e.date);
    const month = monthShortNames[dateObj.getMonth()];
    const day = dateObj.getDate();
    const badgeClass = e.type || 'academic';
    const badgeLabel = e.type === 'academic' ? 'Academic' : e.type === 'holiday' ? 'Holiday' : 'Exam';

    const evCard = document.createElement('div');
    evCard.className = 'event-list-item';
    evCard.innerHTML = `
      <div class="event-item-date">
        <span class="event-month">${month}</span>
        <span class="event-day">${day}</span>
      </div>
      <div class="event-item-info">
        <span class="event-item-title">${e.title}</span>
        <span class="event-item-details">${e.details ? e.details.substring(0, 100) : ''}</span>
        <div class="event-item-meta">
          <span class="event-badge ${badgeClass}">${badgeLabel}</span>
          ${e.time ? `<span>🕒 ${e.time}</span>` : ''}
        </div>
      </div>
    `;
    container.appendChild(evCard);
  });
}

// ==================== DOCUMENTS VIEW ====================
function renderDocumentsView() {
  const almanac = state.documents.find(d => d.id === 'almanac');
  const holiday = state.documents.find(d => d.id === 'holidays');

  // Almanac UI card updates
  const almBadge = document.getElementById('almanac-status-badge');
  const almName = document.getElementById('almanac-display-name');
  const almDate = document.getElementById('almanac-display-date');
  
  if (almanac) {
    almBadge.textContent = 'Active';
    almBadge.className = 'doc-status-badge active';
    almName.textContent = almanac.fileName;
    almDate.textContent = `Uploaded: ${formatDate(almanac.uploadDate)} (${almanac.academicYear || ''})`;
  } else {
    almBadge.textContent = 'Missing';
    almBadge.className = 'doc-status-badge missing';
    almName.textContent = 'College Almanac (Master)';
    almDate.textContent = 'Not uploaded yet';
  }

  // Holiday UI card updates
  const holBadge = document.getElementById('holiday-status-badge');
  const holName = document.getElementById('holiday-display-name');
  const holDate = document.getElementById('holiday-display-date');
  
  if (holiday) {
    holBadge.textContent = 'Active';
    holBadge.className = 'doc-status-badge active';
    holName.textContent = holiday.fileName;
    holDate.textContent = `Uploaded: ${formatDate(holiday.uploadDate)}`;
  } else {
    holBadge.textContent = 'Missing';
    holBadge.className = 'doc-status-badge missing';
    holName.textContent = 'General Holidays PDF';
    holDate.textContent = 'Not uploaded yet';
  }

  // Render Timetables List
  renderTimetablesList();
}

function renderTimetablesList() {
  const listBody = document.getElementById('timetables-table-body');
  listBody.innerHTML = '';
  
  const timetables = state.documents.filter(d => d.type === 'timetable');

  if (timetables.length === 0) {
    listBody.innerHTML = '<div class="empty-state">No exam timetables uploaded yet for this semester.</div>';
    return;
  }

  timetables.forEach(tt => {
    const row = document.createElement('div');
    row.className = 'table-row';
    row.innerHTML = `
      <div style="font-weight: 500;">${tt.fileName}</div>
      <div>${formatDate(tt.uploadDate)}</div>
      <div class="table-cell-actions">
        <button class="btn btn-danger btn-icon delete-tt-btn" data-id="${tt.id}" title="Delete Timetable">
          <svg width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 013.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 00-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 00-7.5 0" />
          </svg>
        </button>
      </div>
    `;
    listBody.appendChild(row);
  });

  // Attach delete buttons listeners
  document.querySelectorAll('.delete-tt-btn').forEach(btn => {
    btn.addEventListener('click', async (e) => {
      const docId = btn.getAttribute('data-id');
      const docName = btn.closest('.table-row').firstElementChild.textContent;
      
      if (confirm(`Are you sure you want to delete "${docName}"? This will remove all exams listed in this timetable from your calendar.`)) {
        await AcademicDB.deleteDocument(docId);
        await AcademicDB.deleteEventsByDocument(docId);
        
        // Reload global state
        state.documents = await AcademicDB.getAllDocuments();
        state.events = await AcademicDB.getAllEvents();
        
        renderDocumentsView();
        
        await AcademicDB.addReminder({
          title: 'Timetable Deleted',
          message: `Exam timetable "${docName}" was deleted.`,
          timestamp: new Date().toISOString()
        });
      }
    });
  });
}

// ==================== CALENDAR EVENTS LIST VIEW ====================
function renderEventsListView() {
  const container = document.getElementById('events-list-table-body');
  const filterVal = document.getElementById('event-type-filter').value;
  container.innerHTML = '';

  let filteredEvents = [...state.events];
  if (filterVal !== 'all') {
    filteredEvents = filteredEvents.filter(e => e.type === filterVal);
  }

  // Sort events by date descending or ascending. Let's do chronological (ascending)
  filteredEvents.sort((a, b) => a.date.localeCompare(b.date));

  if (filteredEvents.length === 0) {
    container.innerHTML = '<div class="empty-state">No events found matching this filter.</div>';
    return;
  }

  filteredEvents.forEach(e => {
    const badgeClass = e.type || 'academic';
    const badgeLabel = e.type === 'academic' ? 'Academic' : e.type === 'holiday' ? 'Holiday' : 'Exam';
    
    // Date range format
    let dateRangeStr = formatDate(e.date);
    if (e.endDate && e.endDate !== e.date) {
      dateRangeStr += ` to ${formatDate(e.endDate)}`;
    }

    const row = document.createElement('div');
    row.className = 'table-row';
    row.style.gridTemplateColumns = '2fr 1fr 1fr 1fr';
    row.innerHTML = `
      <div style="display:flex; flex-direction:column; gap: 4px;">
        <span style="font-weight: 500;">${e.title}</span>
        <span style="font-size:0.75rem; color:var(--text-muted);">${e.details || ''}</span>
      </div>
      <div>${dateRangeStr}</div>
      <div><span class="event-badge ${badgeClass}">${badgeLabel}</span></div>
      <div style="font-size:0.8rem; color:var(--text-muted); text-overflow:ellipsis; overflow:hidden; white-space:nowrap;">
        ${e.documentName || 'Master Almanac'}
      </div>
    `;
    container.appendChild(row);
  });
}

// Event Type filter dropdown change listener
document.getElementById('event-type-filter').addEventListener('change', () => {
  renderEventsListView();
});

// ==================== SETTINGS VIEW ====================
function renderSettingsView() {
  if (state.user) {
    document.getElementById('settings-username').value = state.user.name;
    document.getElementById('settings-email').value = state.user.email;
    document.getElementById('settings-department').value = state.user.department;
  }

  const almanac = state.documents.find(d => d.id === 'almanac');
  const holiday = state.documents.find(d => d.id === 'holidays');

  const almName = document.getElementById('settings-almanac-name');
  const almDate = document.getElementById('settings-almanac-date');
  const holName = document.getElementById('settings-holiday-name');
  const holDate = document.getElementById('settings-holiday-date');

  if (almanac) {
    almName.textContent = `${almanac.fileName} (Academic Year: ${almanac.academicYear || ''})`;
    almDate.textContent = formatDate(almanac.uploadDate);
  } else {
    almName.textContent = 'Almanac PDF (Master)';
    almDate.textContent = 'Missing';
  }

  if (holiday) {
    holName.textContent = holiday.fileName;
    holDate.textContent = formatDate(holiday.uploadDate);
  } else {
    holName.textContent = 'General Holidays PDF';
    holDate.textContent = 'Missing';
  }
}

// Save Profile handler
document.getElementById('save-profile-btn').addEventListener('click', async () => {
  const name = document.getElementById('settings-username').value.trim();
  const email = document.getElementById('settings-email').value.trim();
  const department = document.getElementById('settings-department').value.trim();

  if (!name || !email || !department) {
    alert('Please fill in all profile details.');
    return;
  }

  state.user = { name, email, department };
  await AcademicDB.saveProfile(state.user);
  updateUserSidebar();
  
  alert('Profile updated successfully!');
});

// ==================== MASTER REPLACEMENT AND EXAM UPLOADS ====================
function setupDocumentManagementListeners() {
  const fileInputs = {
    almanac: document.getElementById('settings-almanac-file-input'),
    holidays: document.getElementById('settings-holiday-file-input')
  };

  // Replace Almanac Button (Settings & Docs View)
  const replaceAlmanacTriggers = [
    document.getElementById('doc-replace-almanac-btn'),
    document.getElementById('settings-replace-almanac-trigger')
  ];
  
  replaceAlmanacTriggers.forEach(btn => {
    if (btn) {
      btn.addEventListener('click', () => {
        document.getElementById('almanac-warning-modal').classList.add('active');
      });
    }
  });

  // Modal proceed button for Almanac replacement
  document.getElementById('confirm-almanac-replace').addEventListener('click', () => {
    document.getElementById('almanac-warning-modal').classList.remove('active');
    fileInputs.almanac.click();
  });

  // Hidden Almanac input handler
  fileInputs.almanac.addEventListener('change', async (e) => {
    if (e.target.files.length > 0) {
      await performMasterUpload(e.target.files[0], 'almanac');
    }
  });

  // Replace Holidays Button (Settings & Docs View)
  const replaceHolidayTriggers = [
    document.getElementById('doc-replace-holiday-btn'),
    document.getElementById('settings-replace-holiday-trigger')
  ];
  
  replaceHolidayTriggers.forEach(btn => {
    if (btn) {
      btn.addEventListener('click', () => {
        document.getElementById('holiday-confirm-modal').classList.add('active');
      });
    }
  });

  // Modal proceed button for Holiday calendar replacement
  document.getElementById('confirm-holiday-replace').addEventListener('click', () => {
    document.getElementById('holiday-confirm-modal').classList.remove('active');
    fileInputs.holidays.click();
  });

  // Hidden Holidays input handler
  fileInputs.holidays.addEventListener('change', async (e) => {
    if (e.target.files.length > 0) {
      await performMasterUpload(e.target.files[0], 'holidays');
    }
  });

  // Exam Timetables modal triggering
  const uploadTTrigger = document.getElementById('upload-timetable-btn-trigger');
  const ttModal = document.getElementById('upload-timetable-modal');
  
  uploadTTrigger.addEventListener('click', () => {
    // Clear modal fields
    document.getElementById('timetable-custom-title').value = '';
    document.getElementById('timetable-file-input').value = '';
    document.getElementById('confirm-timetable-upload').disabled = true;
    
    // Reset dropzone
    const ttSuccess = document.getElementById('timetable-upload-success');
    const ttText = document.getElementById('tt-dropzone-text');
    ttSuccess.style.display = 'none';
    ttText.style.display = 'block';
    
    ttModal.classList.add('active');
  });

  // Config timetable dropzone
  const ttDropzone = document.getElementById('timetable-dropzone');
  const ttInput = document.getElementById('timetable-file-input');
  
  configureDropzone(ttDropzone, ttInput, (file) => {
    const filenameEl = document.getElementById('timetable-uploaded-filename');
    const ttSuccess = document.getElementById('timetable-upload-success');
    const ttText = document.getElementById('tt-dropzone-text');
    
    filenameEl.textContent = file.name;
    ttSuccess.style.display = 'flex';
    ttText.style.display = 'none';
    
    document.getElementById('confirm-timetable-upload').removeAttribute('disabled');
  });

  // Confirm Timetable Upload (performs extraction & merge)
  document.getElementById('confirm-timetable-upload').addEventListener('click', async () => {
    const customTitle = document.getElementById('timetable-custom-title').value.trim() || 'Exam Schedule';
    const file = ttInput.files[0] || (ttDropzone.files ? ttDropzone.files[0] : null); // Fetch files from drag n drop fallback
    
    if (!file) {
      alert('Please select a PDF file first.');
      return;
    }

    const confirmBtn = document.getElementById('confirm-timetable-upload');
    confirmBtn.textContent = 'Extracting exam events...';
    confirmBtn.disabled = true;

    try {
      const parentAlmanac = state.documents.find(d => d.id === 'almanac');
      const activeYear = parentAlmanac ? parentAlmanac.academicYear : '2026-27';
      const id = `timetable_${Date.now()}`;
      
      const docRecord = {
        id,
        type: 'timetable',
        fileName: `${customTitle} (${file.name})`,
        fileBlob: file,
        uploadDate: new Date().toISOString(),
        academicYear: activeYear
      };

      await AcademicDB.saveDocument(docRecord);
      
      const examEvents = await PDFHelper.extractEvents(file, 'timetable', activeYear, customTitle);
      await AcademicDB.saveEvents(examEvents);

      // Reload state
      state.documents = await AcademicDB.getAllDocuments();
      state.events = await AcademicDB.getAllEvents();

      ttModal.classList.remove('active');
      renderDocumentsView();
      
      alert(`Exam timetable "${customTitle}" uploaded. Events merged with calendar!`);
      
      await AcademicDB.addReminder({
        title: 'Timetable Merged',
        message: `Merged exam schedule "${customTitle}" with academic calendar.`,
        timestamp: new Date().toISOString()
      });
    } catch (err) {
      console.error(err);
      alert('Timetable extraction failed: ' + err.message);
    } finally {
      confirmBtn.textContent = 'Upload & Extract';
      confirmBtn.disabled = false;
    }
  });
}

/**
 * Handle replace upload for Almanac or Holiday PDF
 */
async function performMasterUpload(file, type) {
  try {
    const parentAlmanac = state.documents.find(d => d.id === 'almanac');
    const academicYear = parentAlmanac ? parentAlmanac.academicYear : '2026-27';

    // 1. Delete old events belonging to this master document
    await AcademicDB.deleteEventsByDocument(type);

    // 2. Save document record
    const docRecord = {
      id: type,
      type: type,
      fileName: file.name,
      fileBlob: file,
      uploadDate: new Date().toISOString(),
      academicYear: academicYear
    };
    await AcademicDB.saveDocument(docRecord);

    // 3. Extract and save new events
    const newEvents = await PDFHelper.extractEvents(file, type, academicYear);
    await AcademicDB.saveEvents(newEvents);

    // 4. Refresh State & UI
    state.documents = await AcademicDB.getAllDocuments();
    state.events = await AcademicDB.getAllEvents();

    if (state.currentView === 'dashboard') {
      renderDashboard();
    } else if (state.currentView === 'documents') {
      renderDocumentsView();
    } else if (state.currentView === 'settings') {
      renderSettingsView();
    }

    alert(`Successfully replaced ${type === 'almanac' ? 'Almanac' : 'Holiday Calendar'} file and updated calendar events.`);
    
    await AcademicDB.addReminder({
      title: `${type === 'almanac' ? 'Almanac' : 'Holiday Calendar'} Replaced`,
      message: `File replaced with "${file.name}".`,
      timestamp: new Date().toISOString()
    });
  } catch (err) {
    console.error(err);
    alert('Failed to replace file: ' + err.message);
  }
}

// ==================== ACADEMIC YEAR LOGIC ====================
function checkAcademicYearRollover() {
  const almanac = state.documents.find(d => d.id === 'almanac');
  if (!almanac) return;

  const currentYear = state.currentDate.getFullYear(); // 2026
  const currentMonth = state.currentDate.getMonth(); // 5 (June)
  
  // Parse almanac year (e.g. "2025-26" or "2026-27")
  const almYear = almanac.academicYear || '2025-26';
  const parts = almYear.split('-');
  const almStartYear = parseInt(parts[0], 10); // 2025
  const almEndYear = parts[1] ? (Math.floor(almStartYear / 100) * 100 + parseInt(parts[1], 10)) : almStartYear + 1; // 2026

  // If current date is in or after June of the almanac's end year,
  // it means we are transitioning to the next academic year (June 2026 onwards for an Almanac ending in 2026).
  // Thus, the current almanac is outdated (e.g., if Almanac is 2025-26, and it is June 2026).
  if (currentYear > almEndYear || (currentYear === almEndYear && currentMonth >= 5)) { // June is month index 5
    // Outdated!
    document.getElementById('outdated-year-label').textContent = almYear;
    
    // Open warning prompt
    const modal = document.getElementById('academic-year-prompt-modal');
    modal.classList.add('active');

    // Trigger upload from modal button
    document.getElementById('trigger-year-upload').addEventListener('click', () => {
      modal.classList.remove('active');
      
      // Let's replace the Almanac
      document.getElementById('almanac-warning-modal').classList.add('active');
    });
  }
}

// ==================== CONNECTIONS SIMULATOR ====================
document.getElementById('connect-gcal-btn').addEventListener('click', (e) => {
  const btn = e.target;
  if (btn.textContent === 'Connect') {
    btn.textContent = 'Disconnect';
    btn.className = 'btn btn-danger';
    alert('Successfully synchronized with your Google Calendar account! Events will sync in the background.');
  } else {
    btn.textContent = 'Connect';
    btn.className = 'btn btn-secondary';
  }
});

document.getElementById('connect-outlook-btn').addEventListener('click', (e) => {
  const btn = e.target;
  if (btn.textContent === 'Connect') {
    btn.textContent = 'Disconnect';
    btn.className = 'btn btn-danger';
    alert('Successfully synchronized with your Microsoft Outlook Calendar account! Events will sync in the background.');
  } else {
    btn.textContent = 'Connect';
    btn.className = 'btn btn-secondary';
  }
});

// ==================== UTILITIES ====================
function formatDate(dateStr) {
  if (!dateStr) return '';
  const dateObj = new Date(dateStr);
  if (isNaN(dateObj.getTime())) return dateStr;
  
  const options = { year: 'numeric', month: 'short', day: 'numeric' };
  return dateObj.toLocaleDateString('en-US', options);
}
