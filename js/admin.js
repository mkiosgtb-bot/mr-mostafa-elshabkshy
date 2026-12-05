// تحميل الحصص في قائمة إضافة السؤال
async function loadCoursesDropdown() {
  const select = document.getElementById('q-course-id');
  if (!select) return;
  const courses = await fetchCloudCourses();
  if (!courses || courses.length === 0) {
    select.innerHTML = '<option value="">لا توجد حصص منشورة بعد</option>';
    return;
  }
  select.innerHTML = '<option value="">-- اختر الحصة --</option>' + 
    courses.map(c => `<option value="${c.id}">${c.title} (${c.grade})</option>`).join('');
}
loadCoursesDropdown();

// 1. إضافة كورس جديد ورفعه أونلاين إلى قاعدة البيانات
const addCourseForm = document.getElementById('add-course-form');
if (addCourseForm) {
  addCourseForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = addCourseForm.querySelector('button');
    btn.innerText = "جاري النشر أونلاين...";
    btn.disabled = true;

    const { error } = await cloudDB.from('courses').insert([{
      title: document.getElementById('c-title').value,
      stage: document.getElementById('c-stage').value,
      grade: document.getElementById('c-grade').value,
      price: parseInt(document.getElementById('c-price').value),
      video: document.getElementById('c-video').value
    }]);

    btn.innerText = "نشر الكورس على المنصة";
    btn.disabled = false;

    if (error) {
      alert('❌ حدث خطأ أثناء النشر: ' + error.message);
    } else {
      alert('✅ تم نشر الكورس بنجاح! سيظهر الآن عند جميع الطلاب.');
      addCourseForm.reset();
      loadCoursesDropdown();
      if (typeof loadAdminCoursesList === 'function') loadAdminCoursesList();
    }
  });
}

// 2. إضافة سؤال جديد مرتبط بحصة محددة
const addQForm = document.getElementById('add-question-form');
if (addQForm) {
  addQForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const courseId = parseInt(document.getElementById('q-course-id').value);
    if (!courseId) {
      alert('⚠️ يرجى اختيار الحصة أولاً!');
      return;
    }

    const btn = addQForm.querySelector('button');
    btn.innerText = "جاري الحفظ...";
    btn.disabled = true;

    const { error } = await cloudDB.from('questions').insert([{
      course_id: courseId,
      q: document.getElementById('q-text').value,
      opt1: document.getElementById('opt1').value,
      opt2: document.getElementById('opt2').value,
      opt3: document.getElementById('opt3').value,
      opt4: document.getElementById('opt4').value,
      correct: parseInt(document.getElementById('q-correct').value) - 1
    }]);

    btn.innerText = "إضافة السؤال للامتحان";
    btn.disabled = false;

    if (error) {
      alert('❌ حدث خطأ: ' + error.message);
    } else {
      alert('✅ تمت إضافة السؤال لحصة الكورس بنجاح!');
      addQForm.reset();
      document.getElementById('q-course-id').value = courseId;
    }
  });
}
