let cachedCourses = [];

// جلب الكورسات من Supabase أونلاين
async function loadAllCourses() {
  if (cachedCourses.length > 0) return cachedCourses;
  const data = await fetchCloudCourses();
  cachedCourses = data || [];
  return cachedCourses;
}

// 1. عرض وفلترة الكورسات في صفحة courses.html
const coursesList = document.getElementById('courses-list');
async function renderCourses(stageFilter = 'all') {
  if (!coursesList) return;
  coursesList.innerHTML = '<p style="text-align:center; grid-column:1/-1;">جاري تحميل الحصص...</p>';
  
  const all = await loadAllCourses();
  const filtered = stageFilter === 'all' ? all : all.filter(c => c.stage === stageFilter || (c.grade && c.grade.includes(stageFilter)));
  
   coursesList.innerHTML = filtered.length ? filtered.map(c => {
    const isFree = Number(c.price) === 0;
    return '<div class="card">' +
      '<span class="badge">' + c.grade + '</span>' +
      '<h3 style="margin:15px 0 10px;">' + c.title + '</h3>' +
      (isFree 
        ? '<p style="font-weight:bold; color:#16a34a; margin-bottom:15px;">🎁 حصة مجانية للجميع</p>'
        : '<p style="font-weight:bold; color:#2563eb; margin-bottom:15px;">اشتراك الشهر: ' + c.price + ' جنيه</p>'
      ) +
      '<a href="course-details.html?id=' + c.id + '" class="btn">' + (isFree ? 'مشاهدة الحصة مجاناً' : 'مشاهدة / تفعيل الشهر') + '</a>' +
    '</div>';
  }).join('') : '<p style="text-align:center; grid-column:1/-1;">لا توجد حصص مضافة لهذه المرحلة حالياً.</p>';

}

function filterCourses(stage) {
  renderCourses(stage);
}

if (coursesList) {
  renderCourses('all');
}

// 2. عرض تفاصيل الحصة وتفعيل الاشتراك الشهري في course-details.html
const detailBox = document.getElementById('course-detail-box');
if (detailBox) {
  (async () => {
    detailBox.innerHTML = '<p>جاري تحميل التفاصيل...</p>';
    const params = new URLSearchParams(window.location.search);
    const id = parseInt(params.get('id'));
    const all = await loadAllCourses();
    const course = all.find(c => c.id === id) || all[0];

    if (!course) {
      detailBox.innerHTML = '<p>الحصة غير موجودة.</p>';
      return;
    }

    if (!localStorage.getItem('current_student')) {
      alert('يرجى تسجيل الدخول بحسابك أولاً للمتابعة بنفس رقم الهاتف!');
      window.location.href = 'login.html';
      return;
    }
    
        if (Number(course.price) === 0 || await isStageSubscribed(course.stage)) {
      window.location.href = 'watch.html?id=' + course.id;
      return;
    }


    detailBox.innerHTML = 
      '<span class="badge">' + course.grade + ' (' + course.stage + ')</span>' +
      '<h1 style="margin:15px 0;">' + course.title + '</h1>' +
      '<h3 style="color:#2563eb; margin-bottom:15px;">قيمة الاشتراك الشهري الشامل: ' + course.price + ' جنيه</h3>' +
      '<div style="background:#f1f5f9; padding:15px; border-radius:8px; margin-bottom:20px;">' +
        '<h4>مميزات الاشتراك الشهري (30 يوماً):</h4>' +
        '<p>✔ كود واحد يفتح لك <b>جميع حصص المرحلة (' + course.stage + ')</b> وأي حصة جديدة تنزل خلال الشهر.</p>' +
        '<p>1. حول مبلغ <b>' + course.price + ' جنيه</b> فودافون كاش على رقم: <b>' + PLATFORM_CONFIG.vodafoneCash + '</b></p>' +
        '<p>2. أرسل صورة التحويل واتساب على: <b>' + PLATFORM_CONFIG.supportPhone + '</b> لاستلام كود الشهر.</p>' +
      '</div>' +
      '<div class="form-group" style="max-width:300px;">' +
        '<label>أدخل كود الشهر هنا:</label>' +
        '<input type="text" id="activation-code" placeholder="مثال: SHB-0000">' +
      '</div>' +
      '<button onclick="enrollStage(\'' + course.stage + '\', ' + course.id + ')" class="btn btn-accent">تفعيل اشتراك الشهر</button>';
  })();
}

// 3. تفعيل الاشتراك الشهري للمرحلة لمدة 30 يوماً
async function enrollStage(stageName, courseId) {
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

  alert('🎉 تم تفعيل اشتراك شهر كامل لـ (' + stageName + ')! جميع الحصص مفتوحة لك لمدة 30 يوماً من أي جهاز.');
  window.location.href = 'watch.html?id=' + courseId;
}

// دالة فحص هل اشتراك المرحلة ساري من السيرفر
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
    document.getElementById('welcome-msg').innerText = 'أهلاً بك يا ' + student.name + ' في منصة ' + PLATFORM_CONFIG.teacherName;
    
    const all = await loadAllCourses();
    const subChecks = await Promise.all(all.map(c => isStageSubscribed(c.stage)));
    const activeCourses = all.filter((_, index) => subChecks[index]);
    
    myCoursesBox.innerHTML = activeCourses.length ? activeCourses.map(c => 
      '<div class="card">' +
        '<span class="badge">' + c.grade + '</span>' +
        '<h3 style="margin:10px 0;">' + c.title + '</h3>' +
        '<p style="margin-bottom:10px; color:green; font-weight:bold;">✔ متاح ضمن اشتراك الشهر</p>' +
        '<a href="watch.html?id=' + c.id + '" class="btn">مشاهدة الحصة الآن</a>' +
      '</div>'
    ).join('') : '<p>لا يوجد لديك اشتراك شهري ساري حالياً. اذهب لصفحة الكورسات لتفعيل كود الشهر.</p>';
  })();
}

function logout() {
  localStorage.removeItem('current_student');
  window.location.href = 'index.html';
}

// 6. حماية وتشغيل الفيديو في watch.html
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
      window.location.href = 'course-details.html?id=' + course.id;
      return;
    }


    const titleEl = document.getElementById('lesson-title');
    if (titleEl) titleEl.innerText = course.title;
    videoFrame.src = course.video;

    const examBtn = document.getElementById('lesson-exam-btn');
    if (examBtn) examBtn.href = 'exam.html?course_id=' + course.id;
  })();
}

// 7. عرض الأسئلة ومنع الإعادة وحفظ النتيجة في صفحة exam.html
const examForm = document.getElementById('exam-form');
const questionsContainer = document.getElementById('questions-container');

if (examForm && questionsContainer) {
  let loadedQuestions = [];
  let isSubmitted = false;
  let currentCourse = null;
  const currentStudent = JSON.parse(localStorage.getItem('current_student'));

  (async () => {
    if (!currentStudent || !currentStudent.phone) {
      alert('⚠️ يجب تسجيل الدخول بحسابك أولاً لدخول الامتحان!');
      window.location.href = 'login.html';
      return;
    }

    const params = new URLSearchParams(window.location.search);
    const courseId = parseInt(params.get('course_id'));

    if (!courseId) {
      questionsContainer.innerHTML = '<p style="text-align:center;">يرجى الدخول للامتحان من داخل الحصة أولاً.</p>';
      examForm.querySelector('button[type="submit"]').style.display = 'none';
      return;
    }

    questionsContainer.innerHTML = '<p style="text-align:center;">جاري التحقق من حالة الامتحان...</p>';

    // فحص هل الطالب امتحن مسبقاً من أي جهاز
    const previousResult = await checkStudentExamResult(currentStudent.phone, courseId);
    if (previousResult) {
      examForm.style.display = 'none';
      const resultBox = document.getElementById('exam-result');
      resultBox.style.display = 'block';
      resultBox.innerHTML = 
        '<h2>⚠️ لقد قمت بأداء هذا الامتحان مسبقاً</h2>' +
        '<p style="margin-top:10px; color:#64748b;">لا يُسمح بإعادة الامتحان أكثر من مرة.</p>' +
        '<p style="font-size:1.6rem; font-weight:bold; color:#2563eb; margin:15px 0;">' +
          'درجتك المسجلة: ' + previousResult.score + ' من ' + previousResult.total +
        '</p>' +
        '<a href="dashboard.html" class="btn">العودة لمنصتي</a>';
      return;
    }

    const allCourses = await loadAllCourses();
    currentCourse = allCourses.find(c => c.id === courseId);

    const allQuestions = await fetchCloudQuestions();
    loadedQuestions = (allQuestions || []).filter(item => item.course_id === courseId);

    if (loadedQuestions.length === 0) {
      questionsContainer.innerHTML = '<p style="text-align:center;">لا يوجد امتحان مضاف لهذه الحصة حتى الآن.</p>';
      examForm.querySelector('button[type="submit"]').style.display = 'none';
      return;
    }

    questionsContainer.innerHTML = loadedQuestions.map((item, index) => {
      const options = [item.opt1, item.opt2, item.opt3, item.opt4].filter(Boolean);
      const optionsHtml = options.map((opt, optIndex) => 
        '<label id="lbl_' + index + '_' + optIndex + '" style="display:block; margin-bottom:8px; padding:8px 12px; border-radius:6px; border:1px solid #e2e8f0; cursor:pointer;">' +
          '<input type="radio" name="q_' + index + '" value="' + optIndex + '" required> ' +
          opt +
        '</label>'
      ).join('');

      return '<div class="question-card" id="qcard_' + index + '">' +
        '<h3 style="margin-bottom:12px;">' + (index + 1) + '. ' + item.q + '</h3>' +
        optionsHtml +
      '</div>';
    }).join('');
  })();

  examForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (isSubmitted) return;
    isSubmitted = true;

    const submitBtn = examForm.querySelector('button[type="submit"]');
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.innerText = 'جاري حفظ درجتك...';
    }

    let score = 0;

    loadedQuestions.forEach((item, index) => {
      const selected = document.querySelector('input[name="q_' + index + '"]:checked');
      const selectedVal = selected ? parseInt(selected.value) : -1;

      if (selectedVal === item.correct) {
        score++;
      }

      const options = [item.opt1, item.opt2, item.opt3, item.opt4].filter(Boolean);
      options.forEach((_, optIndex) => {
        const lbl = document.getElementById('lbl_' + index + '_' + optIndex);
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
    });

    const allInputs = examForm.querySelectorAll('input[type="radio"]');
    allInputs.forEach(input => {
      input.disabled = true;
    });

    const params = new URLSearchParams(window.location.search);
    const courseId = parseInt(params.get('course_id'));

    // إرسال النتيجة لقاعدة البيانات فوراً
    await submitStudentExamResult({
      student_name: currentStudent.name,
      student_phone: currentStudent.phone,
      course_id: courseId,
      course_title: currentCourse ? currentCourse.title : ('حصة #' + courseId),
      score: score,
      total: loadedQuestions.length
    });

    if (submitBtn) submitBtn.style.display = 'none';

    const resultBox = document.getElementById('exam-result');
    resultBox.style.display = 'block';
    const msg = score >= loadedQuestions.length / 2 ? '🎉 أحسنت يا بطل! استمر في التفوق.' : '💪 حاول مرة أخرى بعد مراجعة الحصة!';
    resultBox.innerHTML = 
      '<h2>نتيجتك في امتحان الحصة (تم التسجيل بنجاح)</h2>' +
      '<p style="font-size:1.5rem; font-weight:bold; color:#2563eb; margin:15px 0;">' +
        score + ' من ' + loadedQuestions.length +
      '</p>' +
      '<p>' + msg + '</p>';
    resultBox.scrollIntoView({ behavior: 'smooth' });
  });
}






// يشتغل في كل الصفحات ما عدا صفحة الأدمن
if (!window.location.href.includes('admin')) {
    
    // 1. منع الكليك يمين
    document.addEventListener('contextmenu', function (e) {
        e.preventDefault();
    });

    // 2. منع اختصارات الكيبورد لفتح الـ Inspect
    document.addEventListener('keydown', function (e) {
        if (e.key === 'F12') {
            e.preventDefault();
        }
        if (e.ctrlKey && e.shiftKey && (e.key === 'I' || e.key === 'i' || e.key === 'J' || e.key === 'j' || e.key === 'C' || e.key === 'c')) {
            e.preventDefault();
        }
        if (e.ctrlKey && (e.key === 'U' || e.key === 'u')) {
            e.preventDefault();
        }
    });

}
