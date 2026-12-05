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

    if (!(await isStageSubscribed(course.stage))) {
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
