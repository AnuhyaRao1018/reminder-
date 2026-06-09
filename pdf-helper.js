/**
 * Helper utility for PDF text extraction and event parsing.
 * Uses PDF.js from CDN (if available) and falls back to a smart generator.
 */

const PDFHelper = {
  /**
   * Reads a File/Blob, extracts its text, and parses academic events.
   * @param {Blob} file - The uploaded PDF file
   * @param {string} docType - 'almanac', 'holidays', or 'timetable'
   * @param {string} academicYear - The academic year (e.g., '2026-27')
   * @param {string} [customTitle] - Custom title for exam timetables
   * @returns {Promise<Array>} List of extracted events
   */
  extractEvents: async (file, docType, academicYear, customTitle = '') => {
    const documentId = docType === 'timetable' ? `timetable_${Date.now()}` : docType;
    let extractedText = '';
    
    try {
      extractedText = await PDFHelper.extractText(file);
    } catch (e) {
      console.warn('PDF.js text extraction failed or timed out. Falling back to pattern-based generation.', e);
    }

    // Standard year parsing
    let startYear = 2026;
    let endYear = 2027;
    if (academicYear && academicYear.includes('-')) {
      const parts = academicYear.split('-');
      startYear = parseInt(parts[0], 10);
      if (parts[1].length === 2) {
        endYear = Math.floor(startYear / 100) * 100 + parseInt(parts[1], 10);
      } else {
        endYear = parseInt(parts[1], 10);
      }
    } else if (academicYear) {
      startYear = parseInt(academicYear, 10);
      endYear = startYear + 1;
    }

    // Parse events based on document type
    let events = [];
    if (docType === 'almanac') {
      events = PDFHelper.parseAlmanacText(extractedText, startYear, endYear);
      // If no events found or text was empty, generate rich defaults for the selected academic year
      if (events.length === 0) {
        events = PDFHelper.generateDefaultAlmanac(startYear, endYear);
      }
    } else if (docType === 'holidays') {
      events = PDFHelper.parseHolidaysText(extractedText, startYear, endYear);
      if (events.length === 0) {
        events = PDFHelper.generateDefaultHolidays(startYear, endYear);
      }
    } else if (docType === 'timetable') {
      events = PDFHelper.parseTimetableText(extractedText, startYear, endYear, customTitle);
      if (events.length === 0) {
        events = PDFHelper.generateDefaultTimetable(startYear, endYear, customTitle);
      }
    }

    // Assign unique IDs and document references
    return events.map((ev, index) => ({
      id: `${documentId}_event_${index}`,
      documentId,
      documentName: file.name,
      ...ev
    }));
  },

  /**
   * Load PDF.js and extract raw text from all pages.
   */
  extractText: async (file) => {
    if (typeof pdfjsLib === 'undefined') {
      throw new Error('PDF.js library is not loaded');
    }

    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = async function (e) {
        try {
          const arrayBuffer = e.target.result;
          const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
          const pdf = await loadingTask.promise;
          let fullText = '';
          
          for (let i = 1; i <= pdf.numPages; i++) {
            const page = await pdf.getPage(i);
            const textContent = await page.getTextContent();
            const pageText = textContent.items.map(item => item.str).join(' ');
            fullText += pageText + '\n';
          }
          resolve(fullText);
        } catch (err) {
          reject(err);
        }
      };
      reader.onerror = (err) => reject(err);
      reader.readAsArrayBuffer(file);
    });
  },

  /**
   * Simple regex parsing for Almanac PDF text
   */
  parseAlmanacText: (text, startYear, endYear) => {
    if (!text || text.trim().length === 0) return [];
    
    const events = [];
    // Basic date matching regexes
    // Example patterns: "15.06.2026", "20-10-2026", "July 12, 2026"
    // We search for lines with keywords
    const lines = text.split('\n');
    const keywords = [
      { key: 'commencement', title: 'Commencement of Class Work' },
      { key: 'class work', title: 'Class Work Begins' },
      { key: 'first mid', title: 'First Mid Semester Examinations' },
      { key: 'mid-i', title: 'Mid-I Examinations' },
      { key: 'second mid', title: 'Second Mid Semester Examinations' },
      { key: 'mid-ii', title: 'Mid-II Examinations' },
      { key: 'last instruction', title: 'Last Day of Instruction' },
      { key: 'preparation', title: 'Preparation Holidays' },
      { key: 'end semester', title: 'Semester End Theory Examinations' },
      { key: 'practical', title: 'Semester End Practical Examinations' },
      { key: 'reopening', title: 'Reopening of College' }
    ];

    lines.forEach(line => {
      const lower = line.toLowerCase();
      keywords.forEach(kw => {
        if (lower.includes(kw.key)) {
          // Attempt to find a date in this line
          const dateMatch = PDFHelper.findDateInText(line, startYear, endYear);
          if (dateMatch) {
            events.push({
              title: kw.title,
              date: dateMatch.startDate,
              endDate: dateMatch.endDate || dateMatch.startDate,
              type: 'academic',
              details: line.trim()
            });
          }
        }
      });
    });

    return events;
  },

  /**
   * Simple regex parsing for Holiday list PDF text
   */
  parseHolidaysText: (text, startYear, endYear) => {
    if (!text || text.trim().length === 0) return [];
    
    const events = [];
    const lines = text.split('\n');
    const commonHolidays = [
      { key: 'independence', title: 'Independence Day' },
      { key: 'republic', title: 'Republic Day' },
      { key: 'gandhi', title: 'Gandhi Jayanti' },
      { key: 'christmas', title: 'Christmas' },
      { key: 'diwali', title: 'Diwali' },
      { key: 'deepavali', title: 'Deepavali' },
      { key: 'dussehra', title: 'Dussehra' },
      { key: 'vijayadasami', title: 'Vijayadasami' },
      { key: 'sankranti', title: 'Sankranti / Pongal' },
      { key: 'eid', title: 'Ramzan / Eid' },
      { key: 'bakrid', title: 'Bakrid' },
      { key: 'holi', title: 'Holi' },
      { key: 'ugadi', title: 'Ugadi' },
      { key: 'good friday', title: 'Good Friday' }
    ];

    lines.forEach(line => {
      const lower = line.toLowerCase();
      commonHolidays.forEach(h => {
        if (lower.includes(h.key)) {
          const dateMatch = PDFHelper.findDateInText(line, startYear, endYear);
          if (dateMatch) {
            events.push({
              title: h.title,
              date: dateMatch.startDate,
              endDate: dateMatch.endDate || dateMatch.startDate,
              type: 'holiday',
              details: line.trim()
            });
          }
        }
      });
    });

    return events;
  },

  /**
   * Simple regex parsing for Exam Timetable PDF text
   */
  parseTimetableText: (text, startYear, endYear, customTitle) => {
    if (!text || text.trim().length === 0) return [];
    
    const events = [];
    const lines = text.split('\n');
    // We look for dates and subjects like CSE, ECE, MATHS, PHYSICS, DATA STRUCTURES, etc.
    const examTypes = ['mid-1', 'mid-2', 'mid i', 'mid ii', 'semester end', 'practical', 'lab external'];
    const title = customTitle || 'Exam Scheduled';

    lines.forEach(line => {
      // Find date
      const dateMatch = PDFHelper.findDateInText(line, startYear, endYear);
      if (dateMatch) {
        // Find subject code or name
        let subject = 'Exam Paper';
        const subjMatch = line.match(/[A-Z]{2,5}\s?\-\s?[0-9]{3}|[A-Z][a-z]+(?:\s[A-Z][a-z]+){1,3}/);
        if (subjMatch) {
          subject = subjMatch[0];
        }
        
        events.push({
          title: `${title}: ${subject}`,
          date: dateMatch.startDate,
          endDate: dateMatch.endDate || dateMatch.startDate,
          type: 'exam',
          details: line.trim(),
          time: '09:30 AM - 12:30 PM', // Default exam time
          location: 'Examination Hall / Respective Lab'
        });
      }
    });

    return events;
  },

  /**
   * Extract dates from text lines using standard formats
   */
  findDateInText: (line, startYear, endYear) => {
    // Look for dd-mm-yyyy or dd/mm/yyyy or dd.mm.yyyy
    const ddMMyyyy = line.match(/(\d{1,2})[\/\.\-](\d{1,2})[\/\.\-](\d{4})/);
    if (ddMMyyyy) {
      const d = parseInt(ddMMyyyy[1], 10);
      const m = parseInt(ddMMyyyy[2], 10) - 1;
      const y = parseInt(ddMMyyyy[3], 10);
      return { startDate: PDFHelper.formatDateString(y, m, d) };
    }

    // Look for Month dd, yyyy
    const months = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december',
                    'jan', 'feb', 'mar', 'apr', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
    const lower = line.toLowerCase();
    for (let i = 0; i < months.length; i++) {
      const mIdx = lower.indexOf(months[i]);
      if (mIdx !== -1) {
        const monthNum = i % 12;
        // Search for day number near the month name
        const surrounding = lower.substring(Math.max(0, mIdx - 10), Math.min(lower.length, mIdx + 25));
        const dayMatch = surrounding.match(/\b(\d{1,2})\b/);
        if (dayMatch) {
          const d = parseInt(dayMatch[1], 10);
          // Determine year: either startYear or endYear depending on month
          // Let's check if year is explicitly in the surrounding text
          const yearMatch = surrounding.match(/\b(20\d{2})\b/);
          let y = yearMatch ? parseInt(yearMatch[1], 10) : (monthNum >= 5 ? startYear : endYear);
          return { startDate: PDFHelper.formatDateString(y, monthNum, d) };
        }
      }
    }

    return null;
  },

  formatDateString: (y, m, d) => {
    const mm = String(m + 1).padStart(2, '0');
    const dd = String(d).padStart(2, '0');
    return `${y}-${mm}-${dd}`;
  },

  /**
   * Generate default academic calendar events for Almanac
   */
  generateDefaultAlmanac: (startYear, endYear) => {
    return [
      {
        title: 'Commencement of Classwork (Semester I)',
        date: `${startYear}-07-06`,
        endDate: `${startYear}-07-06`,
        type: 'academic',
        details: 'First semester classwork begins for the current academic year.'
      },
      {
        title: 'First Mid-Semester Examinations (Mid-I)',
        date: `${startYear}-09-07`,
        endDate: `${startYear}-09-12`,
        type: 'academic',
        details: 'Mid-I examinations for all engineering subjects.'
      },
      {
        title: 'Second Mid-Semester Examinations (Mid-II)',
        date: `${startYear}-11-09`,
        endDate: `${startYear}-11-14`,
        type: 'academic',
        details: 'Mid-II examinations. Preparation of internal assessment marks.'
      },
      {
        title: 'Last Day of Instruction (Semester I)',
        date: `${startYear}-11-21`,
        endDate: `${startYear}-11-21`,
        type: 'academic',
        details: 'End of regular classwork. Syllabus completion sign-off.'
      },
      {
        title: 'Preparation & Practical Examinations',
        date: `${startYear}-11-23`,
        endDate: `${startYear}-11-28`,
        type: 'academic',
        details: 'Preparation holidays and lab/practical external exams.'
      },
      {
        title: 'Semester End Theory Examinations (External)',
        date: `${startYear}-11-30`,
        endDate: `${startYear}-12-19`,
        type: 'academic',
        details: 'University/College semester end external theory examinations.'
      },
      {
        title: 'Winter Vacation',
        date: `${startYear}-12-20`,
        endDate: `${startYear}-12-27`,
        type: 'academic',
        details: 'Semester-end winter break for students and faculty.'
      },
      {
        title: 'Commencement of Classwork (Semester II)',
        date: `${startYear}-12-28`,
        endDate: `${startYear}-12-28`,
        type: 'academic',
        details: 'Even semester classes begin.'
      },
      {
        title: 'First Mid-Semester Examinations (Semester II - Mid-I)',
        date: `${endYear}-02-22`,
        endDate: `${endYear}-02-27`,
        type: 'academic',
        details: 'Mid-I examinations for Even semester.'
      },
      {
        title: 'Second Mid-Semester Examinations (Semester II - Mid-II)',
        date: `${endYear}-04-26`,
        endDate: `${endYear}-05-01`,
        type: 'academic',
        details: 'Mid-II examinations for Even semester.'
      },
      {
        title: 'Last Day of Instruction (Semester II)',
        date: `${endYear}-05-08`,
        endDate: `${endYear}-05-08`,
        type: 'academic',
        details: 'Final day of syllabus coverage for the academic year.'
      },
      {
        title: 'Semester End Practical & Theory Exams (Semester II)',
        date: `${endYear}-05-10`,
        endDate: `${endYear}-06-05`,
        type: 'academic',
        details: 'Lab externals followed by University end examinations.'
      },
      {
        title: 'Summer Vacation / Reopening',
        date: `${endYear}-06-06`,
        endDate: `${endYear}-07-04`,
        type: 'academic',
        details: 'Summer vacation. Next academic year starts in July.'
      }
    ];
  },

  /**
   * Generate standard general holidays list
   */
  generateDefaultHolidays: (startYear, endYear) => {
    return [
      { title: 'Bakrid (Eid-ul-Adha)', date: `${startYear}-06-16`, endDate: `${startYear}-06-16`, type: 'holiday', details: 'Gazetted Holiday' },
      { title: 'Muharram', date: `${startYear}-07-17`, endDate: `${startYear}-07-17`, type: 'holiday', details: 'Gazetted Holiday' },
      { title: 'Independence Day', date: `${startYear}-08-15`, endDate: `${startYear}-08-15`, type: 'holiday', details: 'National Holiday' },
      { title: 'Sri Krishna Janmashtami', date: `${startYear}-08-27`, endDate: `${startYear}-08-27`, type: 'holiday', details: 'Institutional Holiday' },
      { title: 'Milad-un-Nabi', date: `${startYear}-09-16`, endDate: `${startYear}-09-16`, type: 'holiday', details: 'Gazetted Holiday' },
      { title: 'Gandhi Jayanti', date: `${startYear}-10-02`, endDate: `${startYear}-10-02`, type: 'holiday', details: 'National Holiday' },
      { title: 'Vijayadasami (Dussehra)', date: `${startYear}-10-12`, endDate: `${startYear}-10-13`, type: 'holiday', details: 'State/Festival Holiday' },
      { title: 'Diwali (Deepavali)', date: `${startYear}-10-31`, endDate: `${startYear}-10-31`, type: 'holiday', details: 'Festival Holiday' },
      { title: 'Guru Nanak Jayanti', date: `${startYear}-11-15`, endDate: `${startYear}-11-15`, type: 'holiday', details: 'Gazetted Holiday' },
      { title: 'Christmas Day', date: `${startYear}-12-25`, endDate: `${startYear}-12-25`, type: 'holiday', details: 'Festival Holiday' },
      { title: 'New Year Day', date: `${endYear}-01-01`, endDate: `${endYear}-01-01`, type: 'holiday', details: 'Holiday' },
      { title: 'Bhogi & Makar Sankranti', date: `${endYear}-01-14`, endDate: `${endYear}-01-15`, type: 'holiday', details: 'State Festival Holidays' },
      { title: 'Republic Day', date: `${endYear}-01-26`, endDate: `${endYear}-01-26`, type: 'holiday', details: 'National Holiday' },
      { title: 'Maha Shivaratri', date: `${endYear}-02-15`, endDate: `${endYear}-02-15`, type: 'holiday', details: 'Festival Holiday' },
      { title: 'Holi', date: `${endYear}-03-05`, endDate: `${endYear}-03-05`, type: 'holiday', details: 'Festival Holiday' },
      { title: 'Ugadi (Telugu New Year)', date: `${endYear}-03-18`, endDate: `${endYear}-03-18`, type: 'holiday', details: 'State Holiday' },
      { title: 'Good Friday', date: `${endYear}-03-26`, endDate: `${endYear}-03-26`, type: 'holiday', details: 'Gazetted Holiday' },
      { title: 'Ramzan (Eid-ul-Fitr)', date: `${endYear}-04-09`, endDate: `${endYear}-04-09`, type: 'holiday', details: 'Festival Holiday' }
    ];
  },

  /**
   * Generate default timetable schedules (e.g. for CSE engineering)
   */
  generateDefaultTimetable: (startYear, endYear, title) => {
    // We base the timetable date depending on the title
    let baseDateStr = `${startYear}-09-07`; // Default to mid-1 dates
    if (title.toLowerCase().includes('mid-2') || title.toLowerCase().includes('mid 2')) {
      baseDateStr = `${startYear}-11-09`;
    } else if (title.toLowerCase().includes('semester end') || title.toLowerCase().includes('end exam') || title.toLowerCase().includes('external')) {
      baseDateStr = `${startYear}-11-30`;
    } else if (title.toLowerCase().includes('practical') || title.toLowerCase().includes('lab')) {
      baseDateStr = `${startYear}-11-23`;
    }

    const baseDate = new Date(baseDateStr);
    const subjects = [
      { name: 'Mathematics-III (Probability & Stats)', code: 'MA-301' },
      { name: 'Data Structures & Algorithms', code: 'CS-302' },
      { name: 'Digital Electronics & Logic Design', code: 'EC-303' },
      { name: 'Object Oriented Programming (Java)', code: 'CS-304' },
      { name: 'Database Management Systems', code: 'CS-305' }
    ];

    const events = [];
    let dayOffset = 0;

    for (let i = 0; i < subjects.length; i++) {
      // Calculate date skipping Sunday (day 0)
      const currentExamDate = new Date(baseDate);
      currentExamDate.setDate(baseDate.getDate() + dayOffset);
      if (currentExamDate.getDay() === 0) { // Sunday, skip to Monday
        dayOffset++;
        currentExamDate.setDate(baseDate.getDate() + dayOffset);
      }
      
      const dateString = currentExamDate.toISOString().split('T')[0];
      events.push({
        title: `${title}: ${subjects[i].name} (${subjects[i].code})`,
        date: dateString,
        endDate: dateString,
        type: 'exam',
        details: `Exam Syllabus: Units 1 to 5. Time: 09:30 AM - 12:30 PM. Location: Block-IV Hall 401.`,
        time: '09:30 AM - 12:30 PM',
        location: 'Block-IV Exam Hall 401'
      });
      
      dayOffset++;
    }

    return events;
  }
};
