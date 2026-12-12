let cachedCourses = [];

// استخراج ID من رابط جوجل درايف
function extractDriveId(url) {
  if (!url) return null;
  const patterns = [
    /\/file\/d\/([a-zA-Z0-9_-]+)/,
    /[?&]id=([a-zA-Z0-9_-]+)/,
    /\/d\/([a-zA-Z0-9_-]+)/
  ];
  for (const regex of patterns) {
    const match = url.match(regex);
    if (match && match[1]) return match[1];
  }
  return null;
}

// تحويل رابط الفيديو (ميجا MEGA أو درايف أو يوتيوب) لصيغة العرض الداخلي Embed
function getPlayableVideoUrl(rawUrl) {
  const url = (rawUrl || '').trim();
  if (!url) return '';

  // 1. دعم روابط Vimeo مع إخفاء العنوان والبيانات
  const vimeoHost = 'vimeo' + '.com';
  if (url.includes(vimeoHost)) {
    const vimeoMatch = url.match(/vimeo\.com\/(?:video\/)?(\d+)/);
    if (vimeoMatch && vimeoMatch[1]) {
      return 'https://player.' + vimeoHost + '/video/' + vimeoMatch[1] + '?title=0&byline=0&portrait=0&badge=0';
    }
  }

  // 1. دعم روابط تطبيق ميجا MEGA
  const megaHost = 'mega' + '.nz';
  if (url.includes(megaHost)) {
    return url.replace('/file/', '/embed/');
  }

  // 2. دعم روابط جوجل درايف
  const driveHost = 'drive.google' + '.com';
  if (url.includes(driveHost)) {
    const fileId = extractDriveId(url);
    if (fileId) {
      return 'https://' + driveHost + '/file/d/' + fileId + '/preview';
    }
  }

  // 3. دعم روابط يوتيوب
  const ytHost = 'youtube' + '.com';
  const ytShort = 'youtu' + '.be';
  if (url.includes(ytHost) || url.includes(ytShort)) {
    const regExp = /(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?|shorts)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/\s]{11})/;
    const match = url.match(regExp);
    if (match && match[1]) {
      return 'https://www.' + ytHost + '/embed/' + match[1] + '?rel=0&modestbranding=1';
    }
  }

  return url;
}

// فك تشفير محتوى الحصة (امتحان مستقل + الوقت أم حصة فيديو + مذكرة PDF)
function parseCourseMedia(rawVideoField) {
  const raw = (rawVideoField || '').trim();
  if (raw.startsWith('__EXAM_ONLY__')) {
    const timeMatch = raw.match(/\|TIME\|(\d+)/);
    const durationMinutes = timeMatch ? parseInt(timeMatch[1]) : 0;
    return { isExamOnly: true, durationMinutes, videoUrl: '', pdfUrl: '' };
  }
  const parts = raw.split('|PDF|');
  const videoUrl = getPlayableVideoUrl(parts[0] || '');
  let pdfUrl = (parts[1] || '').trim();

  const driveHost = 'drive.google' + '.com';
  if (pdfUrl && pdfUrl.includes(driveHost)) {
    const fileId = extractDriveId(pdfUrl);
    if (fileId) {
      pdfUrl = 'https://' + driveHost + '/file/d/' + fileId + '/view?usp=sharing';
    }
  }

  return { isExamOnly: false, durationMinutes: 0, videoUrl, pdfUrl };
}

// فك محتوى السؤال لاستخراج الصورة والنص وشرح الإجابة
function parseQuestionContent(rawQ) {
  let content = (rawQ || '').trim();
  let explanation = '';

  // فصل شرح الإجابة إذا كان موجوداً
  if (content.includes('||EXP||')) {
    const parts = content.split('||EXP||');
    content = parts[0].trim();
    explanation = (parts[1] || '').trim();
  }

  if (content.startsWith('[IMG:')) {
    const endBracket = content.indexOf(']');
    if (endBracket !== -1) {
      let imgSrc = content.slice(5, endBracket).trim();
      const text = content.slice(endBracket + 1).trim();
      const driveHost = 'drive.google' + '.com';
      if (imgSrc.includes(driveHost)) {
        const dId = extractDriveId(imgSrc);
        if (dId) {
          imgSrc = 'https://lh3.googleusercontent' + '.com/d/' + dId;
        }
      }
      return { imageUrl: imgSrc, text, explanation };
    }
  }
  return { imageUrl: '', text: content, explanation };
}

// جلب الكورسات والامتحانات من Supabase أونلاين
async function loadAllCourses() {
  if (cachedCourses.length > 0) return cachedCourses;
  const data = await fetchCloudCourses();
  cachedCourses = data || [];
  return cachedCourses;
}

// 1. عرض وفلترة الكورسات والامتحانات في صفحة courses.html
const coursesList = document.getElementById('courses-list');

async function renderCourses(stageFilter = 'all', subGradeFilter = 'all') {
  if (!coursesList) return;
  coursesList.innerHTML = '<p style="text-align:center; grid-column:1/-1; font-weight:bold;">جاري تحميل المحتوى...</p>';
  
  const all = await loadAllCourses();
  let filtered = all.filter(c => c.stage !== 'ابتدائي' && !(c.grade && c.grade.includes('ابتدائي')));

  if (stageFilter === 'exams') {
    filtered = filtered.filter(c => (c.video || '').startsWith('__EXAM_ONLY__'));
  } else if (stageFilter !== 'all') {
    filtered = filtered.filter(c => c.stage === stageFilter || (c.grade && c.grade.includes(stageFilter)));
    if (subGradeFilter !== 'all') {
      filtered = filtered.filter(c => c.grade && c.grade.includes(subGradeFilter));
    }
  }
  
  coursesList.innerHTML = filtered.length ? filtered.map(c => {
    const isFree = Number(c.price) === 0;
    const media = parseCourseMedia(c.video);
    const isExamOnly = media.isExamOnly;
    const targetUrl = isExamOnly
      ? (isFree ? `exam.html?course_id=${c.id}` : `course-details.html?id=${c.id}`)
      : `course-details.html?id=${c.id}`;
    const timeInfo = (isExamOnly && media.durationMinutes > 0) ? ` (⏱️ ${media.durationMinutes} دقيقة)` : '';

    return `<div class="card ${isExamOnly ? 'exam-card' : ''}">` +
      `<div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">` +
        `<span class="badge">${c.grade}</span>` +
        `<span class="badge badge-blue">${isExamOnly ? '📝 امتحان إلكتروني' + timeInfo : '🎥 حصة شرح'}</span>` +
      `</div>` +
      `<h3 style="margin:15px 0 10px;">${c.title}</h3>` +
      (isFree 
        ? `<p style="font-weight:bold; color:#16a34a; margin-bottom:15px;">🎁 ${isExamOnly ? 'امتحان مجاني للجميع' : 'حصة مجانية للجميع'}</p>`
        : `<p style="font-weight:bold; color:#2563eb; margin-bottom:15px;">اشتراك الشهر: ${c.price} جنيه</p>`
      ) +
      `<a href="${targetUrl}" class="btn ${isExamOnly ? 'btn-accent' : ''}" style="width:100%;">` +
        (isExamOnly 
          ? (isFree ? '📝 ابدأ الامتحان مجاناً' : '📝 دخول / تفعيل الامتحان')
          : (isFree ? '▶️ مشاهدة الحصة مجاناً' : '▶️ مشاهدة / تفعيل الشهر')) +
      `</a>` +
    `</div>`;
  }).join('') : '<p style="text-align:center; grid-column:1/-1;">لا توجد عناصر مضافة لهذا القسم حالياً.</p>';
}
function selectMainStage(stage, btnEl) {
  document.querySelectorAll('.filter-btn').forEach(btn => btn.classList.remove('active-filter'));
  if (btnEl) btnEl.classList.add('active-filter');

  const subPrep = document.getElementById('sub-prep');
  const subSec = document.getElementById('sub-sec');
  if (subPrep) subPrep.style.display = 'none';
  if (subSec) subSec.style.display = 'none';

  if (stage === 'إعدادي' && subPrep) {
    subPrep.style.display = 'flex';
    subPrep.querySelectorAll('.sub-btn').forEach((b, i) => b.classList.toggle('active-filter', i === 0));
  } else if (stage === 'ثانوي' && subSec) {
    subSec.style.display = 'flex';
    subSec.querySelectorAll('.sub-btn').forEach((b, i) => b.classList.toggle('active-filter', i === 0));
  }

  renderCourses(stage, 'all');
}

function filterBySubGrade(mainStage, subGrade, btnEl) {
  document.querySelectorAll('.sub-btn').forEach(btn => btn.classList.remove('active-filter'));
  if (btnEl) btnEl.classList.add('active-filter');
  renderCourses(mainStage, subGrade);
}

if (coursesList) {
  renderCourses('all', 'all');
}

// 2. عرض تفاصيل الحصة وتفعيل الاشتراك الشهري في course-details.html
const detailBox = document.getElementById('course-detail-box');
if (detailBox) {
  (async () => {
    detailBox.innerHTML = '<p style="text-align:center; font-weight:bold;">جاري تحميل التفاصيل...</p>';
    const params = new URLSearchParams(window.location.search);
    const id = parseInt(params.get('id'));
    const all = await loadAllCourses();
    const course = all.find(c => c.id === id) || all[0];

    if (!course) {
      detailBox.innerHTML = '<p style="text-align:center;">المحتوى غير موجود حالياً.</p>';
      return;
    }

    if (!localStorage.getItem('current_student')) {
      alert('يرجى تسجيل الدخول بحسابك أولاً للمتابعة بنفس رقم الهاتف!');
      window.location.href = 'login.html';
      return;
    }

    const media = parseCourseMedia(course.video);
    const nextDestination = media.isExamOnly
      ? `exam.html?course_id=${course.id}`
      : `watch.html?id=${course.id}`;
    
    if (Number(course.price) === 0 || await isStageSubscribed(course.stage)) {
      window.location.href = nextDestination;
      return;
    }

    detailBox.innerHTML = 
      `<span class="badge">${course.grade} (${course.stage})</span>` +
      `<h1 style="margin:15px 0;">${course.title}</h1>` +
      `<h3 style="color:#2563eb; margin-bottom:15px;">قيمة الاشتراك الشهري الشامل: ${course.price} جنيه</h3>` +
      `<div style="background:#f8fafc; padding:18px; border-radius:12px; border:1px solid #e2e8f0; margin-bottom:20px;">` +
        `<h4 style="margin-bottom:8px;">✨ مميزات الاشتراك الشهري (30 يوماً):</h4>` +
        `<p>✔ كود واحد يفتح لك <b>جميع حصص وامتحانات المرحلة (${course.stage})</b> وأي محتوى جديد ينزل خلال الشهر.</p>` +
        `<p style="margin-top:8px;">1. حول مبلغ <b>${course.price} جنيه</b> فودافون كاش على رقم: <b>${PLATFORM_CONFIG.vodafoneCash}</b></p>` +
        `<p>2. أرسل صورة التحويل واتساب على: <b>${PLATFORM_CONFIG.supportPhone}</b> لاستلام كود الشهر.</p>` +
      `</div>` +
      `<div class="form-group" style="max-width:320px;">` +
        `<label>أدخل كود الشهر هنا:</label>` +
        `<input type="text" id="activation-code" placeholder="مثال: SHB-0000">` +
      `</div>` +
      `<button onclick="enrollStage('${course.stage}', ${course.id}, ${media.isExamOnly})" class="btn btn-accent">تفعيل اشتراك الشهر</button>`;
  })();
}

// 3. تفعيل الاشتراك الشهري للمرحلة لمدة 30 يوماً
async function enrollStage(stageName, courseId, isExamOnly = false) {
  const student = JSON.parse(localStorage.getItem('current_student'));
  if (!student || !student.phone) {
    alert('⚠️ لازم تسجل دخول بحسابك الأول قبل إدخال الكود!');
    window.location.href = 'login.html';
    return;
  }

  const enteredCode = document.getElementById('activation-code').value.trim().toUpperCase();
  if (!enteredCode) {
    alert('⚠️ يرجى إدخال كود التفعيل أولاً!');
    return;
  }

  const isValid = await verifyCodeFromCloud(enteredCode, student.phone, stageName);

  if (!isValid) {
    alert('❌ كود التفعيل غير صحيح أو تم استخدامه من قبل! تواصل مع أ/ مصطفى للحصول على كود صالح.');
    return;
  }

  alert(`🎉 تم تفعيل اشتراك شهر كامل لـ (${stageName})! جميع الحصص والامتحانات مفتوحة لك لمدة 30 يوماً من أي جهاز.`);
  window.location.href = isExamOnly ? `exam.html?course_id=${courseId}` : `watch.html?id=${courseId}`;
}

// فحص هل اشتراك المرحلة ساري من السيرفر
async function isStageSubscribed(stageName) {
  const currentStudent = JSON.parse(localStorage.getItem('current_student'));
  if (!currentStudent || !currentStudent.phone) return false;
  return await isStageSubscribedCloud(currentStudent.phone, stageName);
}

// 4. تسجيل الدخول وحفظ حساب الطالب
const loginForm = document.getElementById('login-form');
if (loginForm) {
  const phoneInput = document.getElementById('student-phone');

  phoneInput.addEventListener('input', function () {
    this.value = this.value.replace(/[^0-9]/g, '').slice(0, 11);
  });

  loginForm.addEventListener('submit', (e) => {
    e.preventDefault();

    const name = document.getElementById('student-name').value.trim();
    const phone = phoneInput.value.trim();
    const grade = document.getElementById('student-grade').value;

    if (name.length < 3) {
      alert('❌ يرجى كتابة اسم الطالب ثلاثي بشكل صحيح.');
      return;
    }

    const egyptPhoneRegex = /^01[0125][0-9]{8}$/;
    if (!egyptPhoneRegex.test(phone)) {
      alert('❌ رقم الهاتف غير صحيح! يجب أن يتكون من 11 رقم ويبدأ بـ 010 أو 011 أو 012 أو 015.');
      return;
    }

    const student = { name, phone, grade };
    localStorage.setItem('current_student', JSON.stringify(student));
    window.location.href = 'dashboard.html';
  });
}

// 5. لوحة تحكم الطالب dashboard.html
const myCoursesBox = document.getElementById('my-courses');
if (myCoursesBox) {
  (async () => {
    const student = JSON.parse(localStorage.getItem('current_student'));
    if (!student) {
      window.location.href = 'login.html';
      return;
    }
    document.getElementById('welcome-msg').innerText = `أهلاً بك يا ${student.name} في منصة ${PLATFORM_CONFIG.teacherName}`;
    
    const all = await loadAllCourses();
    const subChecks = await Promise.all(all.map(c => Number(c.price) === 0 ? true : isStageSubscribed(c.stage)));
    const activeCourses = all.filter((_, index) => subChecks[index]);
    
    myCoursesBox.innerHTML = activeCourses.length ? activeCourses.map(c => {
      const media = parseCourseMedia(c.video);
      const isExamOnly = media.isExamOnly;
      const isFree = Number(c.price) === 0;
      const link = isExamOnly ? `exam.html?course_id=${c.id}` : `watch.html?id=${c.id}`;
      const timeNote = (isExamOnly && media.durationMinutes > 0) ? ` (⏱️ ${media.durationMinutes} دقيقة)` : '';
      return `<div class="card ${isExamOnly ? 'exam-card' : ''}">` +
        `<span class="badge">${c.grade}</span>` +
        `<h3 style="margin:12px 0;">${c.title}</h3>` +
        `<p style="margin-bottom:14px; color:#16a34a; font-weight:bold;">✔ ${isFree ? 'متاح مجاناً' : 'متاح ضمن اشتراك الشهر'}${timeNote}</p>` +
        `<a href="${link}" class="btn ${isExamOnly ? 'btn-accent' : ''}" style="width:100%;">` +
          (isExamOnly ? '📝 ابدأ الامتحان الآن' : '▶️ مشاهدة الحصة الآن') +
        `</a>` +
      `</div>`;
    }).join('') : '<p>لا يوجد لديك اشتراك شهري ساري حالياً. اذهب لصفحة الكورسات لتفعيل كود الشهر.</p>';
  })();
}

function logout() {
  localStorage.removeItem('current_student');
  window.location.href = 'index.html';
}
// 6. حماية وتشغيل الفيديو والمذكرة PDF في watch.html
const videoFrame = document.getElementById('lesson-video');
if (videoFrame) {
  (async () => {
    const currentStudent = JSON.parse(localStorage.getItem('current_student'));
    if (!currentStudent || !currentStudent.phone) {
      alert('⚠️ يجب تسجيل الدخول برقم هاتفك أولاً لمشاهدة الحصة!');
      window.location.href = 'login.html';
      return;
    }

    const params = new URLSearchParams(window.location.search);
    const id = parseInt(params.get('id'));
    const all = await loadAllCourses();
    const course = all.find(c => c.id === id);

    if (!course) {
      alert('الحصة غير موجودة!');
      window.location.href = 'courses.html';
      return;
    }

    if (Number(course.price) !== 0 && !(await isStageSubscribed(course.stage))) {
      alert('⚠️ يجب تفعيل اشتراك الشهر لهذه المرحلة أولاً!');
      window.location.href = `course-details.html?id=${course.id}`;
      return;
    }

    const media = parseCourseMedia(course.video);
    if (media.isExamOnly) {
      window.location.href = `exam.html?course_id=${course.id}`;
      return;
    }

    const titleEl = document.getElementById('lesson-title');
    if (titleEl) titleEl.innerText = course.title;

    videoFrame.src = media.videoUrl;

    // تفعيل زر المذكرة PDF إذا كان مضافاً
    const pdfBtn = document.getElementById('lesson-pdf');
    if (pdfBtn) {
      if (media.pdfUrl) {
        pdfBtn.href = media.pdfUrl;
        pdfBtn.style.display = 'inline-flex';
      } else {
        pdfBtn.style.display = 'none';
      }
    }

    const examBtn = document.getElementById('lesson-exam-btn');
    if (examBtn) examBtn.href = `exam.html?course_id=${course.id}`;
  })();
}

// 7. عرض الأسئلة (بالصور أو الكتابة) ومنع الإعادة وحفظ النتيجة + العداد التنازلي في exam.html
const examForm = document.getElementById('exam-form');
const questionsContainer = document.getElementById('questions-container');

if (examForm && questionsContainer) {
  let loadedQuestions = [];
  let isSubmitted = false;
  let currentCourse = null;
  let examTimerInterval = null;
  const currentStudent = JSON.parse(localStorage.getItem('current_student'));

  // دالة تسليم الامتحان (تعمل سواء بالضغط على الزر أو تلقائياً عند انتهاء الوقت)
  async function finishAndSubmitExam(isAutoTimeout = false) {
    if (isSubmitted) return;
    isSubmitted = true;

    if (examTimerInterval) {
      clearInterval(examTimerInterval);
      examTimerInterval = null;
    }

    const timerBar = document.getElementById('exam-timer-bar');
    if (timerBar) timerBar.style.display = 'none';

    const submitBtn = examForm.querySelector('button[type="submit"]');
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.innerText = 'جاري حفظ درجتك وإرسالها للمستر...';
    }

    let score = 0;

    loadedQuestions.forEach((item, index) => {
      const selected = document.querySelector(`input[name="q_${index}"]:checked`);
      const selectedVal = selected ? parseInt(selected.value) : -1;

      if (selectedVal === item.correct) {
        score++;
      }

      const options = [item.opt1, item.opt2, item.opt3, item.opt4].filter(Boolean);
      options.forEach((_, optIndex) => {
        const lbl = document.getElementById(`lbl_${index}_${optIndex}`);
        if (!lbl) return;

        if (optIndex === item.correct) {
          lbl.style.backgroundColor = '#dcfce7';
          lbl.style.borderColor = '#16a34a';
          lbl.style.color = '#15803d';
          lbl.style.fontWeight = 'bold';
          lbl.innerHTML += ' <span style="float:left;">✔ الإجابة الصحيحة</span>';
        } else if (optIndex === selectedVal && selectedVal !== item.correct) {
          lbl.style.backgroundColor = '#fee2e2';
          lbl.style.borderColor = '#dc2626';
          lbl.style.color = '#b91c1c';
          lbl.innerHTML += ' <span style="float:left;">❌ إجابتك (خطأ)</span>';
        }
      });

      const parsedQ = parseQuestionContent(item.q);
      if (parsedQ.explanation) {
        const qCard = document.getElementById(`qcard_${index}`);
        if (qCard && !document.getElementById(`exp_${index}`)) {
          const expBox = document.createElement('div');
          expBox.id = `exp_${index}`;
          expBox.style.cssText = 'margin-top:12px; padding:12px; background:#eff6ff; border-right:4px solid #2563eb; border-radius:6px; color:#1e3a8a; font-size:0.95rem; line-height:1.6;';
          expBox.innerHTML = `<strong>💡 شرح وتفسير الإجابة:</strong><br>${parsedQ.explanation}`;
          qCard.appendChild(expBox);
        }
      }
    });
    const allInputs = examForm.querySelectorAll('input[type="radio"]');
    allInputs.forEach(input => {
      input.disabled = true;
    });

    const params = new URLSearchParams(window.location.search);
    const courseId = parseInt(params.get('course_id'));
    localStorage.removeItem(`exam_end_${currentStudent.phone}_${courseId}`);

    const saved = await submitStudentExamResult({
      student_name: currentStudent.name,
      student_phone: currentStudent.phone,
      course_id: courseId,
      course_title: currentCourse ? currentCourse.title : (`امتحان #${courseId}`),
      score: score,
      total: loadedQuestions.length
    });

    if (!saved) {
      alert('⚠️ تنبيه: لم يتم حفظ الدرجة في السيرفر! تأكد من الاتصال بالإنترنت.');
    }

    if (submitBtn) submitBtn.style.display = 'none';

    const resultBox = document.getElementById('exam-result');
    resultBox.style.display = 'block';
    const timeoutBanner = isAutoTimeout 
      ? '<p style="color:#dc2626; font-weight:bold; margin-bottom:10px;">⏰ انتهى وقت الامتحان وتم تسليم إجاباتك تلقائياً!</p>' 
      : '';
    const msg = score >= loadedQuestions.length / 2 ? '🎉 أحسنت يا بطل! استمر في التفوق.' : '💪 حاول مرة أخرى بعد مراجعة الحصة!';
    resultBox.innerHTML = 
      timeoutBanner +
      `<h2>نتيجتك في الامتحان ${saved ? '(تم الإرسال للمستر ✔)' : ''}</h2>` +
      `<p style="font-size:2rem; font-weight:900; color:#2563eb; margin:15px 0;">${score} من ${loadedQuestions.length}</p>` +
      `<p style="margin-bottom:20px; color:#475569; font-weight:700;">${msg}</p>` +
      '<a href="dashboard.html" class="btn">العودة لمنصتي</a>';
  }

  // دالة تشغيل العداد التنازلي للامتحان
  function startExamCountdown(durationMinutes, courseId) {
    if (!durationMinutes || durationMinutes <= 0) return;

    const timerBar = document.getElementById('exam-timer-bar');
    const timerDisplay = document.getElementById('exam-timer-display');
    if (!timerBar || !timerDisplay) return;

    const storageKey = `exam_end_${currentStudent.phone}_${courseId}`;
    let endTime = parseInt(localStorage.getItem(storageKey));
    if (!endTime || isNaN(endTime)) {
      endTime = Date.now() + durationMinutes * 60 * 1000;
      localStorage.setItem(storageKey, endTime.toString());
    }

    timerBar.style.display = 'block';

    function updateTimerTick() {
      if (isSubmitted) {
        clearInterval(examTimerInterval);
        return;
      }
      const remainingMs = endTime - Date.now();
      if (remainingMs <= 0) {
        timerDisplay.innerText = '00:00';
        clearInterval(examTimerInterval);
        finishAndSubmitExam(true);
        return;
      }
      const totalSeconds = Math.floor(remainingMs / 1000);
      const mins = Math.floor(totalSeconds / 60);
      const secs = totalSeconds % 60;
      timerDisplay.innerText = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    }

    updateTimerTick();
    examTimerInterval = setInterval(updateTimerTick, 1000);
  }

  (async () => {
    if (!currentStudent || !currentStudent.phone) {
      alert('⚠️ يجب تسجيل الدخول بحسابك أولاً لدخول الامتحان!');
      window.location.href = 'login.html';
      return;
    }

    const params = new URLSearchParams(window.location.search);
    const courseId = parseInt(params.get('course_id'));

    if (!courseId) {
      questionsContainer.innerHTML = '<p style="text-align:center;">يرجى الدخول للامتحان من داخل الحصة أو صفحة الامتحانات أولاً.</p>';
      examForm.querySelector('button[type="submit"]').style.display = 'none';
      return;
    }

    questionsContainer.innerHTML = '<p style="text-align:center;">جاري التحقق من حالة الامتحان...</p>';

    const allCourses = await loadAllCourses();
    currentCourse = allCourses.find(c => c.id === courseId);

    if (currentCourse && Number(currentCourse.price) !== 0 && !(await isStageSubscribed(currentCourse.stage))) {
      alert('⚠️ يجب تفعيل اشتراك الشهر لهذه المرحلة أولاً لدخول الامتحان!');
      window.location.href = `course-details.html?id=${currentCourse.id}`;
      return;
    }

    const examTitleEl = document.getElementById('exam-page-title');
    if (examTitleEl && currentCourse) {
      examTitleEl.innerText = `اختبار: ${currentCourse.title}`;
    }

    const previousResult = await checkStudentExamResult(currentStudent.phone, courseId);
    if (previousResult) {
      examForm.style.display = 'none';
      const resultBox = document.getElementById('exam-result');
      resultBox.style.display = 'block';
      resultBox.innerHTML = 
        '<h2>⚠️ لقد قمت بأداء هذا الامتحان مسبقاً</h2>' +
        '<p style="margin-top:10px; color:#64748b;">لا يُسمح بإعادة الامتحان أكثر من مرة.</p>' +
        `<p style="font-size:1.6rem; font-weight:bold; color:#2563eb; margin:15px 0;">درجتك المسجلة: ${previousResult.score} من ${previousResult.total}</p>` +
        '<a href="dashboard.html" class="btn">العودة لمنصتي</a>';
      return;
    }

    const allQuestions = await fetchCloudQuestions();
    loadedQuestions = (allQuestions || []).filter(item => item.course_id === courseId);

    if (loadedQuestions.length === 0) {
      questionsContainer.innerHTML = '<p style="text-align:center;">لا يوجد أسئلة مضافة لهذا الامتحان حتى الآن.</p>';
      examForm.querySelector('button[type="submit"]').style.display = 'none';
      return;
    }

    questionsContainer.innerHTML = loadedQuestions.map((item, index) => {
      const parsedQ = parseQuestionContent(item.q);
      const options = [item.opt1, item.opt2, item.opt3, item.opt4].filter(Boolean);
      const optionsHtml = options.map((opt, optIndex) => 
        `<label id="lbl_${index}_${optIndex}" class="option-label">` +
          `<input type="radio" name="q_${index}" value="${optIndex}" required> ` +
          `${opt}` +
        `</label>`
      ).join('');

      const imageHtml = parsedQ.imageUrl
        ? `<div class="question-image-box"><img src="${parsedQ.imageUrl}" alt="صورة السؤال ${index + 1}" loading="lazy"></div>`
        : '';

      const textHtml = parsedQ.text
        ? `<h3 style="margin-bottom:12px;">${index + 1}. ${parsedQ.text}</h3>`
        : `<h3 style="margin-bottom:12px;">السؤال رقم (${index + 1}):</h3>`;

      return `<div class="question-card" id="qcard_${index}">` +
        textHtml +
        imageHtml +
        optionsHtml +
      `</div>`;
    }).join('');

    // تشغيل العداد التنازلي إذا كان للامتحان مدة محددة
    if (currentCourse) {
      const media = parseCourseMedia(currentCourse.video);
      if (media.durationMinutes > 0) {
        startExamCountdown(media.durationMinutes, courseId);
      }
    }
  })();

  examForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    await finishAndSubmitExam(false);
  });
}


   


