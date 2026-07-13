/**
 * Mini LMS - Main SPA UI Controller and Router (Classic Script)
 */

// Global state variables
let currentExamQuestions = [];
let currentExamId = '';
let autoSaveInterval = null;
let chartInstance = null;

// Initialize when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
  // Initialize Lucide Icons
  lucide.createIcons();
  
  // Initialize PWA Handler
  initPWA();
  
  // Set up API Link display
  document.getElementById('setup-api-url').value = ApiClient.getApiUrl();

  // Bind theme toggle
  initTheme();

  // Router Listeners
  window.addEventListener('hashchange', router);
  router(); // Run on initial load

  // Bind Auth listeners
  setupAuthEventListeners();

  // Bind Admin/Settings listeners
  setupAdminEventListeners();
});

/**
 * Basic Theme Manager
 */
function initTheme() {
  const toggleBtn = document.getElementById('theme-toggle-btn');
  
  const isDark = localStorage.getItem('LMS_DARK_THEME') === 'true';
  if (isDark) {
    document.body.classList.add('dark-theme');
    toggleBtn.querySelector('i').setAttribute('data-lucide', 'sun');
  }

  toggleBtn.addEventListener('click', () => {
    const isDarkNow = document.body.classList.toggle('dark-theme');
    localStorage.setItem('LMS_DARK_THEME', isDarkNow);
    toggleBtn.innerHTML = isDarkNow ? '<i data-lucide="sun"></i>' : '<i data-lucide="moon"></i>';
    lucide.createIcons();
  });
}

/**
 * Main SPA Router
 */
function router() {
  const hash = window.location.hash || '#login';
  
  const nav = document.getElementById('app-nav');
  const logoutBtn = document.getElementById('logout-btn');

  if (hash !== '#exam' && autoSaveInterval) {
    clearInterval(autoSaveInterval);
    autoSaveInterval = null;
  }

  if (AuthService.isLoggedIn()) {
    logoutBtn.style.display = 'inline-flex';
    const user = AuthService.getUserInfo();
    if (user.role === 'Admin') {
      nav.innerHTML = `
        <a href="#admin" class="nav-link ${hash === '#admin' ? 'active' : ''}">จัดการข้อสอบ</a>
        <a href="#student-dashboard" class="nav-link ${hash === '#student-dashboard' ? 'active' : ''}">ทดลองสอบ (โหมดนักเรียน)</a>
      `;
    } else {
      nav.innerHTML = `
        <a href="#student-dashboard" class="nav-link ${hash === '#student-dashboard' ? 'active' : ''}">หน้าแรก</a>
      `;
    }
  } else {
    logoutBtn.style.display = 'none';
    nav.innerHTML = '';
    if (hash !== '#login' && hash !== '#register') {
      window.location.hash = '#login';
      return;
    }
  }

  document.querySelectorAll('main > section').forEach(section => {
    section.style.display = 'none';
  });

  switch (hash) {
    case '#login':
      document.getElementById('view-login').style.display = 'block';
      break;
    case '#register':
      document.getElementById('view-register').style.display = 'block';
      break;
    case '#student-dashboard':
      if (!AuthService.isLoggedIn()) { window.location.hash = '#login'; break; }
      document.getElementById('view-student-dashboard').style.display = 'block';
      loadStudentDashboard();
      break;
    case '#exam':
      if (!AuthService.isLoggedIn()) { window.location.hash = '#login'; break; }
      document.getElementById('view-exam').style.display = 'block';
      loadExamEnvironment();
      break;
    case '#review':
      if (!AuthService.isLoggedIn()) { window.location.hash = '#login'; break; }
      document.getElementById('view-review').style.display = 'block';
      break;
    case '#admin':
      const user = AuthService.getUserInfo();
      if (!AuthService.isLoggedIn() || user.role !== 'Admin') { 
        window.location.hash = '#student-dashboard'; 
        break; 
      }
      document.getElementById('view-admin').style.display = 'block';
      loadAdminDashboard();
      break;
    default:
      document.getElementById('view-login').style.display = 'block';
  }

  lucide.createIcons();
}

/**
 * Configure Authentication Listeners
 */
function setupAuthEventListeners() {
  document.getElementById('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('login-email').value;
    const password = document.getElementById('login-password').value;
    
    try {
      const res = await AuthService.login({ email, password });
      alert(`เข้าสู่ระบบสำเร็จ ยินดีต้อนรับ ${res.fullName}`);
      window.location.hash = res.role === 'Admin' ? '#admin' : '#student-dashboard';
    } catch (err) {
      alert(`เข้าสู่ระบบไม่สำเร็จ: ${err.message}`);
    }
  });

  document.getElementById('register-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fullName = document.getElementById('reg-name').value;
    const studentId = document.getElementById('reg-student-id').value;
    const email = document.getElementById('reg-email').value;
    const password = document.getElementById('reg-password').value;

    try {
      await AuthService.register({ studentId, fullName, email, password });
      alert('ลงทะเบียนสำเร็จ! กรุณารอแอดมินอนุมัติสิทธิ์การเข้าใช้งาน');
      window.location.hash = '#login';
    } catch (err) {
      alert(`สมัครสมาชิกไม่สำเร็จ: ${err.message}`);
    }
  });

  document.getElementById('logout-btn').addEventListener('click', () => {
    AuthService.logout();
  });

  document.getElementById('save-api-url-btn').addEventListener('click', () => {
    const url = document.getElementById('setup-api-url').value.trim();
    if (url) {
      localStorage.setItem('LMS_API_URL', url);
      alert('บันทึก API URL เรียบร้อยแล้ว');
    } else {
      localStorage.removeItem('LMS_API_URL');
      alert('ลบ API URL เรียบร้อย');
    }
  });
}

/**
 * Load Student Dashboard
 */
async function loadStudentDashboard() {
  const user = AuthService.getUserInfo();
  document.getElementById('student-welcome-title').innerText = `สวัสดี, ${user.fullName}`;

  const availableContainer = document.getElementById('available-exams-list');
  const completedContainer = document.getElementById('completed-exams-list');

  availableContainer.innerHTML = '<p style="color: var(--text-secondary);">กำลังโหลดแบบทดสอบ...</p>';
  completedContainer.innerHTML = '<p style="color: var(--text-secondary);">กำลังโหลดประวัติ...</p>';

  try {
    const examsRes = await ApiClient.request('getExams');
    const historyRes = await ApiClient.request('getHistory', 'GET', { email: user.email });

    availableContainer.innerHTML = '';
    const completedExamIds = (historyRes.history || []).map(h => h.examId);

    const availableExams = examsRes.exams.filter(ex => !completedExamIds.includes(ex.examId));
    if (availableExams.length === 0) {
      availableContainer.innerHTML = '<p style="color: var(--text-secondary);">ไม่มีแบบทดสอบคงเหลือในระบบของคุณ</p>';
    } else {
      availableExams.forEach(ex => {
        const item = document.createElement('div');
        item.className = 'card';
        item.style.padding = '20px';
        item.style.marginBottom = '12px';
        item.style.display = 'flex';
        item.style.justifyContent = 'space-between';
        item.style.alignItems = 'center';
        
        item.innerHTML = `
          <div>
            <h4>${ex.examName}</h4>
            <small style="color: var(--text-secondary);">เวอร์ชัน: ${ex.version} | จำนวนข้อ: ${ex.questionCount}</small>
          </div>
          <button class="btn btn-primary start-exam-btn" data-id="${ex.examId}">เริ่มสอบ</button>
        `;
        availableContainer.appendChild(item);
      });

      document.querySelectorAll('.start-exam-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
          currentExamId = e.target.getAttribute('data-id');
          window.location.hash = '#exam';
        });
      });
    }

    completedContainer.innerHTML = '';
    if (!historyRes.history || historyRes.history.length === 0) {
      completedContainer.innerHTML = '<p style="color: var(--text-secondary);">ยังไม่มีประวัติการทำแบบทดสอบ</p>';
    } else {
      historyRes.history.forEach(hist => {
        const item = document.createElement('div');
        item.className = 'card';
        item.style.padding = '16px';
        item.style.marginBottom = '12px';
        
        item.innerHTML = `
          <div class="flex-between">
            <div>
              <strong>${hist.examName}</strong>
              <div style="font-size: 12px; color: var(--text-secondary); margin-top: 4px;">
                วันที่ทำสอบ: ${new Date(hist.submittedAt).toLocaleDateString('th-TH')}
              </div>
            </div>
            <div style="text-align: right;">
              <span style="font-weight: 700; color: var(--accent-color);">${hist.score} / ${hist.totalQuestions}</span>
              <button class="btn btn-secondary review-past-btn" data-result-id="${hist.resultId}" style="margin-left: 10px; padding: 6px 12px; font-size: 12px;">ดูเฉลย</button>
            </div>
          </div>
        `;
        completedContainer.appendChild(item);
      });

      document.querySelectorAll('.review-past-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
          const resultId = e.target.getAttribute('data-result-id');
          const targetRecord = historyRes.history.find(h => h.resultId === resultId);
          if (targetRecord) {
            renderReviewData(targetRecord);
          }
        });
      });
    }
  } catch (err) {
    availableContainer.innerHTML = `<p style="color: var(--accent-danger);">เกิดข้อผิดพลาดในการโหลดข้อมูล: ${err.message}</p>`;
  }
}

/**
 * Load Exam Environment & Setup Auto-save
 */
async function loadExamEnvironment() {
  if (!currentExamId) {
    window.location.hash = '#student-dashboard';
    return;
  }

  const container = document.getElementById('exam-questions-container');
  container.innerHTML = '<p style="color: var(--text-secondary);">กำลังโหลดโจทย์และองค์ประกอบสูตรคณิตศาสตร์...</p>';

  try {
    const res = await ApiClient.request('getQuestions', 'GET', { examId: currentExamId });
    currentExamQuestions = res.questions;
    
    document.getElementById('exam-title-display').innerText = `แบบทดสอบวิชาคณิตศาสตร์ (จำนวนข้อ: ${currentExamQuestions.length})`;

    const savedProgress = localStorage.getItem(`LMS_EXAM_PROGRESS_${currentExamId}`);
    const answers = savedProgress ? JSON.parse(savedProgress) : {};

    container.innerHTML = '';
    currentExamQuestions.forEach((q, idx) => {
      const isFillBlank = q.tags.includes('FillInTheBlank');
      const card = document.createElement('div');
      card.className = 'card';
      card.setAttribute('data-q-id', q.questionId);
      
      let choicesHtml = '';
      if (isFillBlank) {
        choicesHtml = `
          <div class="form-group" style="margin-top: 16px;">
            <label class="form-label">คำตอบของคุณ (เติมคำตอบลงในช่องว่าง)</label>
            <input type="text" class="form-control exam-answer-input" data-q-id="${q.questionId}" value="${answers[q.questionId] || ''}">
          </div>
        `;
      } else {
        q.choices.forEach((choice, cIdx) => {
          const isChecked = answers[q.questionId] == cIdx ? 'checked' : '';
          choicesHtml += `
            <label style="display: flex; align-items: center; gap: 12px; margin-bottom: 12px; cursor: pointer; padding: 10px; border-radius: var(--radius-sm); border: 1px solid var(--border-color); background-color: var(--bg-tertiary);">
              <input type="radio" name="radio_${q.questionId}" class="exam-radio-input" data-q-id="${q.questionId}" value="${cIdx}" ${isChecked}>
              <span>${choice}</span>
            </label>
          `;
        });
      }

      card.innerHTML = `
        <div style="display: flex; justify-content: space-between; margin-bottom: 16px;">
          <strong>ข้อที่ ${idx + 1}</strong>
          <span style="font-size: 12px; color: var(--text-secondary);">${q.tags.join(', ')}</span>
        </div>
        <p style="margin-bottom: 16px; font-size: 16px; font-weight: 500; line-height: 1.6;">${q.questionText}</p>
        ${q.imageUrl ? `<img src="${q.imageUrl}" style="max-width: 100%; border-radius: var(--radius-md); margin-bottom: 16px; display: block;" alt="Question figure">` : ''}
        <div class="choices-container">
          ${choicesHtml}
        </div>
      `;
      container.appendChild(card);
    });

    renderMathElements(container);
    setupAutoSave();

  } catch (err) {
    container.innerHTML = `<p style="color: var(--accent-danger);">เกิดข้อผิดพลาดในการโหลดข้อสอบ: ${err.message}</p>`;
  }
}

/**
 * Auto-save responses logic
 */
function setupAutoSave() {
  const getAnswers = () => {
    const answers = {};
    document.querySelectorAll('.exam-radio-input:checked').forEach(input => {
      answers[input.getAttribute('data-q-id')] = input.value;
    });
    document.querySelectorAll('.exam-answer-input').forEach(input => {
      answers[input.getAttribute('data-q-id')] = input.value;
    });
    return answers;
  };

  const statusEl = document.getElementById('autosave-status');
  autoSaveInterval = setInterval(() => {
    const answers = getAnswers();
    localStorage.setItem(`LMS_EXAM_PROGRESS_${currentExamId}`, JSON.stringify(answers));
    
    statusEl.innerHTML = '<i data-lucide="cloud-check" style="width: 16px; height: 16px; display: inline-block; vertical-align: middle; color: var(--accent-success);"></i> ความคืบหน้าบันทึกแล้ว';
    lucide.createIcons();
    setTimeout(() => {
      statusEl.innerHTML = '<i data-lucide="cloud-check" style="width: 16px; height: 16px; display: inline-block; vertical-align: middle;"></i> บันทึกอัตโนมัติ';
      lucide.createIcons();
    }, 1500);
  }, 5000);

  document.getElementById('exam-submit-btn').onclick = async () => {
    if (confirm('คุณแน่ใจหรือไม่ว่าต้องการส่งกระดาษคำตอบวิชาคณิตศาสตร์?')) {
      const answers = getAnswers();
      try {
        const res = await ApiClient.request('submitExam', 'POST', {
          examId: currentExamId,
          answers
        });
        
        localStorage.removeItem(`LMS_EXAM_PROGRESS_${currentExamId}`);
        clearInterval(autoSaveInterval);
        
        alert(`ส่งข้อสอบเรียบร้อย! คุณได้คะแนน: ${res.score} / ${res.totalQuestions}`);
        renderReviewData(res);
      } catch (err) {
        alert('ส่งคำตอบล้มเหลว: ' + err.message);
      }
    }
  };
}

/**
 * Render Review view
 */
function renderReviewData(record) {
  window.location.hash = '#review';
  
  const scoreDisplay = document.getElementById('review-score-display');
  const percentDisplay = document.getElementById('review-percent-display');
  const container = document.getElementById('review-questions-container');

  scoreDisplay.innerText = `${record.score} / ${record.totalQuestions}`;
  const percent = Math.round((record.score / record.totalQuestions) * 100);
  percentDisplay.innerText = `คิดเป็น ${percent}%`;

  container.innerHTML = '';
  
  const questions = record.reviewQuestions || [];
  
  if (questions.length === 0) {
    container.innerHTML = '<p style="color: var(--text-secondary); text-align: center;">ไม่มีข้อมูลแบบละเอียดสำหรับการประเมินครั้งนี้</p>';
    return;
  }

  questions.forEach((q, idx) => {
    const isCorrect = q.isCorrect;
    const card = document.createElement('div');
    card.className = 'card';
    card.style.borderLeft = `6px solid ${isCorrect ? 'var(--accent-success)' : 'var(--accent-danger)'}`;
    
    let choicesHtml = '';
    const showRadioOptions = q.choices && q.choices.length > 0;
    
    if (showRadioOptions) {
      q.choices.forEach((choice, cIdx) => {
        let borderStyle = 'border: 1px solid var(--border-color);';
        let bgStyle = 'background-color: var(--bg-tertiary);';
        let labelAdd = '';

        if (cIdx == q.correctAnswer) {
          borderStyle = 'border: 2px solid var(--accent-success);';
          bgStyle = 'background-color: rgba(52, 199, 89, 0.05);';
          labelAdd = ' <strong style="color: var(--accent-success);">(คำตอบที่ถูกต้อง)</strong>';
        }
        if (cIdx == q.submittedAnswer && !isCorrect) {
          borderStyle = 'border: 2px solid var(--accent-danger);';
          bgStyle = 'background-color: rgba(255, 59, 48, 0.05);';
          labelAdd = ' <strong style="color: var(--accent-danger);">(คำตอบของคุณ)</strong>';
        }

        choicesHtml += `
          <div style="display: flex; align-items: center; gap: 12px; margin-bottom: 12px; padding: 10px; border-radius: var(--radius-sm); ${borderStyle} ${bgStyle}">
            <i data-lucide="${cIdx == q.correctAnswer ? 'check-circle' : (cIdx == q.submittedAnswer ? 'x-circle' : 'circle')}" style="width: 18px; color: ${cIdx == q.correctAnswer ? 'var(--accent-success)' : (cIdx == q.submittedAnswer ? 'var(--accent-danger)' : 'var(--text-secondary)')};"></i>
            <span>${choice} ${labelAdd}</span>
          </div>
        `;
      });
    } else {
      choicesHtml = `
        <div style="margin-bottom: 12px; padding: 12px; border-radius: var(--radius-sm); background-color: var(--bg-tertiary);">
          <p>คำตอบของคุณ: <strong style="color: ${isCorrect ? 'var(--accent-success)' : 'var(--accent-danger)'};">${q.submittedAnswer || 'ไม่ตอบ'}</strong></p>
          <p style="margin-top: 6px;">คำตอบที่ถูกต้อง: <strong style="color: var(--accent-success);">${q.correctAnswer}</strong></p>
        </div>
      `;
    }

    card.innerHTML = `
      <div style="display: flex; justify-content: space-between; margin-bottom: 16px;">
        <strong>ข้อที่ ${idx + 1} (${isCorrect ? 'ถูกต้อง' : 'ตอบผิด'})</strong>
        <i data-lucide="${isCorrect ? 'check' : 'x'}" style="color: ${isCorrect ? 'var(--accent-success)' : 'var(--accent-danger)'};"></i>
      </div>
      <p style="margin-bottom: 16px; font-size: 16px; font-weight: 500;">${q.questionText}</p>
      ${q.imageUrl ? `<img src="${q.imageUrl}" style="max-width: 100%; border-radius: var(--radius-md); margin-bottom: 16px; display: block;" alt="Question figure">` : ''}
      <div class="choices-container" style="margin-bottom: 16px;">
        ${choicesHtml}
      </div>
      <div class="card" style="margin: 0; padding: 16px; background-color: var(--bg-tertiary); border: 1px dashed var(--border-color);">
        <h5 style="color: var(--accent-color); margin-bottom: 6px;">วิธีทำ / คำอธิบายแบบละเอียด</h5>
        <p>${q.explanation || 'ไม่มีคำอธิบายประกอบ'}</p>
      </div>
    `;
    container.appendChild(card);
  });

  renderMathElements(container);
  lucide.createIcons();
}

/**
 * Math rendering compiler triggers
 */
function renderMathElements(element) {
  if (typeof renderMathInElement !== 'undefined') {
    renderMathInElement(element, {
      delimiters: [
        {left: '$$', right: '$$', display: true},
        {left: '$', right: '$', display: false},
        {left: '\\(', right: '\\)', display: false},
        {left: '\\[', right: '\\]', display: true}
      ],
      throwOnError: false
    });
  } else {
    console.warn('KaTeX auto-render library is not fully initialized.');
  }
}

/**
 * Configure Admin Portal Event Listeners
 */
function setupAdminEventListeners() {
  const importBtn = document.getElementById('admin-import-docx-btn');
  const fileInput = document.getElementById('admin-import-file-input');
  const progressStatus = document.getElementById('import-progress-status');

  importBtn.addEventListener('click', async () => {
    const files = fileInput.files;
    if (files.length === 0) {
      alert('กรุณาเลือกไฟล์ข้อสอบ .docx หรือ .json ก่อนดำเนินการ');
      return;
    }

    importBtn.disabled = true;
    progressStatus.innerHTML = '<p>กำลังประมวลผลไฟล์และนำเข้าข้อสอบ...</p>';

    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        progressStatus.innerHTML += `<p>กำลังวิเคราะห์ไฟล์ที่ ${i + 1}/${files.length}: ${file.name}...</p>`;
        
        let parsedData;
        if (file.name.toLowerCase().endsWith('.json')) {
          const text = await file.text();
          parsedData = JSON.parse(text);
          progressStatus.innerHTML += `<p style="color: var(--accent-success);">อ่านไฟล์ JSON สำเร็จ พบข้อสอบ "${parsedData.examName}" จำนวน ${parsedData.questions.length} ข้อ. กำลังอัปโหลด...</p>`;
        } else {
          const arrayBuffer = await file.arrayBuffer();
          parsedData = await DocxParser.parseDocx(arrayBuffer, file.name);
          progressStatus.innerHTML += `<p style="color: var(--accent-success);">วิเคราะห์ DOCX สำเร็จ พบ ${parsedData.questions.length} ข้อ. กำลังอัปโหลด...</p>`;
        }
        
        await ApiClient.request('importExam', 'POST', parsedData);
        progressStatus.innerHTML += `<p style="color: var(--accent-success); font-weight: 600;">✓ นำเข้าข้อสอบ "${parsedData.examName}" สำเร็จ!</p>`;
      }
      alert('ดำเนินการนำเข้าไฟล์ทั้งหมดเสร็จสิ้น!');
      fileInput.value = '';
      loadAdminDashboard();
    } catch (err) {
      progressStatus.innerHTML += `<p style="color: var(--accent-danger);">เกิดข้อผิดพลาดในการนำเข้า: ${err.message}</p>`;
      alert('การนำเข้ามีข้อผิดพลาดบางประการ: ' + err.message);
    } finally {
      importBtn.disabled = false;
    }
  });

  document.getElementById('admin-backup-btn').addEventListener('click', async () => {
    try {
      const res = await ApiClient.request('backup');
      const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(res.backup));
      const downloadAnchor = document.createElement('a');
      downloadAnchor.setAttribute("href", dataStr);
      downloadAnchor.setAttribute("download", `math_lms_backup_${new Date().toISOString().slice(0,10)}.json`);
      document.body.appendChild(downloadAnchor);
      downloadAnchor.click();
      downloadAnchor.remove();
    } catch (err) {
      alert('การสำรองข้อมูลล้มเหลว: ' + err.message);
    }
  });

  const restoreFileInput = document.getElementById('admin-restore-file-input');
  document.getElementById('admin-restore-trigger-btn').addEventListener('click', () => {
    restoreFileInput.click();
  });

  restoreFileInput.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    if (confirm('คำเตือน! การกู้คืนข้อมูลจะเขียนทับฐานข้อมูลเดิมทั้งหมด คุณต้องการดำเนินการต่อหรือไม่?')) {
      const reader = new FileReader();
      reader.onload = async (evt) => {
        try {
          const backupData = JSON.parse(evt.target.result);
          await ApiClient.request('restore', 'POST', { backup: backupData });
          alert('กู้คืนฐานข้อมูลเรียบร้อยแล้ว!');
          loadAdminDashboard();
        } catch (err) {
          alert('กู้คืนล้มเหลว: ' + err.message);
        }
      };
      reader.readAsText(file);
    }
  });
}

/**
 * Load Admin Dashboard
 */
async function loadAdminDashboard() {
  const pendingTbody = document.getElementById('admin-pending-students-table');
  pendingTbody.innerHTML = '<tr><td colspan="3" style="text-align: center; color: var(--text-secondary);">กำลังโหลดบัญชีค้างอนุมัติ...</td></tr>';

  try {
    const res = await ApiClient.request('getDashboard');
    
    document.getElementById('stat-students').innerText = res.stats.totalStudents;
    document.getElementById('stat-exams').innerText = res.stats.examsCount;
    document.getElementById('stat-attempts').innerText = res.stats.totalAttempts;
    document.getElementById('stat-avg-score').innerText = `${res.stats.averageScore || 0}`;

    pendingTbody.innerHTML = '';
    if (res.pendingStudents.length === 0) {
      pendingTbody.innerHTML = '<tr><td colspan="3" style="text-align: center; color: var(--text-secondary);">ไม่มีบัญชีรออนุมัติในระบบ</td></tr>';
    } else {
      res.pendingStudents.forEach(st => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td>${st.fullName}</td>
          <td>${st.studentId}</td>
          <td>
            <button class="btn btn-primary approve-action-btn" data-id="${st.studentId}" data-status="Approved" style="padding: 6px 12px; font-size: 12px;">อนุมัติ</button>
            <button class="btn btn-secondary approve-action-btn" data-id="${st.studentId}" data-status="Disabled" style="padding: 6px 12px; font-size: 12px; margin-left: 6px; background-color: var(--accent-danger); color: #fff;">ปฏิเสธ</button>
          </td>
        `;
        pendingTbody.appendChild(tr);
      });

      document.querySelectorAll('.approve-action-btn').forEach(btn => {
        btn.addEventListener('click', async (e) => {
          const studentId = e.target.getAttribute('data-id');
          const status = e.target.getAttribute('data-status');
          try {
            await ApiClient.request('approveStudent', 'POST', { studentId, status });
            alert(`ดำเนินการปรับปรุงสถานะผู้ใช้งานสำเร็จ`);
            loadAdminDashboard();
          } catch (err) {
            alert('ล้มเหลว: ' + err.message);
          }
        });
      });
    }

    loadPerformanceChart(res.recentActivities);

  } catch (err) {
    console.error('Failed loading admin data: ' + err.message);
  }
}

/**
 * Generate UI Performance Chart
 */
function loadPerformanceChart(activities) {
  const ctx = document.getElementById('admin-performance-chart').getContext('2d');
  
  if (chartInstance) {
    chartInstance.destroy();
  }

  const actionsMap = {};
  activities.forEach(act => {
    actionsMap[act.action] = (actionsMap[act.action] || 0) + 1;
  });

  const labels = Object.keys(actionsMap).length ? Object.keys(actionsMap) : ['ยังไม่มีข้อมูล'];
  const values = Object.keys(actionsMap).length ? Object.values(actionsMap) : [0];

  chartInstance = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels: labels,
      datasets: [{
        data: values,
        backgroundColor: [
          '#0071e3',
          '#34c759',
          '#ff9500',
          '#ff3b30',
          '#af52de'
        ],
        borderWidth: 0
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: 'right',
          labels: {
            color: '#86868b',
            font: {
              family: 'Prompt'
            }
          }
        }
      }
    }
  });
}
