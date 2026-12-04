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
  
  coursesList.innerHTML = filtered.length ? filtered.map(c => `
    <div class="card">
      <span class="badge">${c.grade}</span>
      <h3 style="margin:15px 0 10px;">${c.title}</h3>
      <p style="font-weight:bold; color:#2563eb; margin-bottom:15px;">اشتراك الشهر: ${c.price} جنيه</p>
      <a href="course-details.html?id=${c.id}" class="btn">مشاهدة / تفعيل الشهر</a>
    </div>
  `).join('') : '<p style="text-align:center; grid-column:1/-1;">لا توجد حصص مضافة لهذه المرحلة حالياً.</p>';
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

    if(!localStorage.getItem('current_student')){
      alert('يرجى تسجيل الدخول بحسابك أولاً للمتابعة بنفس رقم الهاتف!');
      window.location.href = 'login.html';
      return;
    }
    
    if(await isStageSubscribed(course.stage)){
      window.location.href = `watch.html?id=${course.id}`;
      return;
    }

    detailBox.innerHTML = `
      <span class="badge">${course.grade} (${course.stage})</span>
      <h1 style="margin:15px 0;">${course.title}</h1>
      <h3 style="color:#2563eb; margin-bottom:15px;">قيمة الاشتراك الشهري الشامل: ${course.price} جنيه</h3>
      
      <div style="background:#f1f5f9; padding:15px; border-radius:8px; margin-bottom:20px;">
        <h4>مميزات الاشتراك الشهري (30 يوماً):</h4>
        <p>✔ كود واحد يفتح لك <b>جميع حصص المرحلة (${course.stage})</b> وأي حصة جديدة تنزل خلال الشهر.</p>
        <p>1. حول مبلغ <b>${course.price} جنيه</b> فودافون كاش على رقم: <b>${PLATFORM_CONFIG.vodafoneCash}</b></p>
        <p>2. أرسل صورة التحويل واتساب على: <b>${PLATFORM_CONFIG.supportPhone}</b> لاستلام كود الشهر.</p>
      </div>

      <div class="form-group" style="max-width:300px;">
        <label>أدخل كود الشهر هنا:</label>
        <input type="text" id="activation-code" placeholder="مثال: SHB-0000">
      </div>
      <button onclick="enrollStage('${course.stage}', ${course.id})" class="btn btn-accent">تفعيل اشتراك الشهر</button>
    `;
  })();
}

// 3. تفعيل الاشتراك الشهري للمرحلة لمدة 30 يوماً (مسجل على السيرفر برقم الطالب)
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

    // إرسال الكود + رقم الطالب + المرحلة للسيرفر
    const isValid = await verifyCodeFromCloud(enteredCode, student.phone, stageName);

    if (!isValid) {
        alert('❌ كود التفعيل غير صحيح أو تم استخدامه من قبل! تواصل مع أ/ مصطفى للحصول على كود صالح.');
        return;
    }

    alert(`🎉 تم تفعيل اشتراك شهر كامل لـ (${stageName})! جميع الحصص مفتوحة لك لمدة 30 يوماً من أي جهاز.`);
    window.location.href = `watch.html?id=${courseId}`;
}

// دالة فحص هل اشتراك المرحلة ساري من السيرفر
async function isStageSubscribed(stageName) {
    const currentStudent = JSON.parse(localStorage.getItem('current_student'));
    if (!currentStudent || !currentStudent.phone) return false;
    return await isStageSubscribedCloud(currentStudent.phone, stageName);
}

// 4. تسجيل الدخول وحفظ حساب الطالب (بالتحقق الصارم من رقم الهاتف)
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

// 5. لوحة تحكم الطالب dashboard.html (تعرض كل حصص مرحلته تلقائياً)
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
    const subChecks = await Promise.all(all.map(c => isStageSubscribed(c.stage)));
    const activeCourses = all.filter((_, index) => subChecks[index]);
    
    myCoursesBox.innerHTML = activeCourses.length ? activeCourses.map(c => `
      <div class="card">
        <span class="badge">${c.grade}</span>
        <h3 style="margin:10px 0;">${c.title}</h3>
        <p style="margin-bottom:10px; color:green; font-weight:bold;">✔ متاح ضمن اشتراك الشهر</p>
        <a href="watch.html?id=${c.id}" class="btn">مشاهدة الحصة الآن</a>
      </div>
    `).join('') : '<p>لا يوجد لديك اشتراك شهري ساري حالياً. اذهب لصفحة الكورسات لتفعيل كود الشهر.</p>';
  })();
}

function logout() {
  localStorage.removeItem('current_student');
  window.location.href = 'index.html';
}

// 6. حماية وتشغيل الفيديو في watch.html (فحص تسجيل الدخول + اشتراك المرحلة من السيرفر)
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
            window.location.href = `course-details.html?id=${course.id}`;
            return;
        }

        const titleEl = document.getElementById('lesson-title');
        if (titleEl) titleEl.innerText = course.title;
        videoFrame.src = course.video;
    })();
}
