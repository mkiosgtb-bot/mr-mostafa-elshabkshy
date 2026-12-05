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
    }
  });
}

// 2. إضافة سؤال جديد للامتحان ورفعه أونلاين
const addQForm = document.getElementById('add-question-form');
if (addQForm) {
  addQForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = addQForm.querySelector('button');
    btn.innerText = "جاري الحفظ...";
    btn.disabled = true;

    const { error } = await cloudDB.from('questions').insert([{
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
      alert('✅ تمت إضافة السؤال إلى بنك الامتحانات أونلاين!');
      addQForm.reset();
    }
  });
}
