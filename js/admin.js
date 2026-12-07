// استخراج ID من رابط جوجل درايف
function extractGoogleDriveId(url) {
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

// تحويل رابط الفيديو (درايف أو يوتيوب) لصيغة العرض المباشر Embed
function normalizeVideoUrl(rawUrl) {
  const url = (rawUrl || '').trim();
  if (!url) return '';

  if (url.includes('drive.google' + '.com')) {
    const fileId = extractGoogleDriveId(url);
    if (fileId) {
      return ['https:/', 'drive.google' + '.com', 'file', 'd', fileId, 'preview'].join('/');
    }
  }

  if (url.includes('youtube' + '.com') || url.includes('youtu' + '.be')) {
    const ytRegex = /(?:youtube\.com\/(?:[^\/]+\/.+\/|(?:v|e(?:mbed)?|shorts)\/|.*[?&]v=)|youtu\.be\/)([^"&?\/\s]{11})/;
    const match = url.match(ytRegex);
    if (match && match[1]) {
      return ['https:/', 'www.youtube' + '.com', 'embed', match[1] + '?rel=0&modestbranding=1'].join('/');
    }
  }

  return url;
}

// تحويل رابط المذكرة PDF (يدعم درايف مباشرة)
function normalizePdfUrl(rawUrl) {
  const url = (rawUrl || '').trim();
  if (!url) return '';
  if (url.includes('drive.google' + '.com')) {
    const fileId = extractGoogleDriveId(url);
    if (fileId) {
      return ['https:/', 'drive.google' + '.com', 'file', 'd', fileId, 'view?usp=sharing'].join('/');
    }
  }
  return url;
}


// ضغط الصورة المرفوعة من الجهاز لتخزينها بسلاسة في قاعدة البيانات
function compressImageFile(file, maxWidth = 900, quality = 0.78) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;

        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width);
          width = maxWidth;
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        resolve(dataUrl);
      };
      img.onerror = () => reject(new Error('تعذر قراءة ملف الصورة'));
      img.src = event.target.result;
    };
    reader.onerror = () => reject(new Error('فشل تحميل الصورة'));
    reader.readAsDataURL(file);
  });
}

// تحميل الحصص والامتحانات في قائمة إضافة السؤال
async function loadCoursesDropdown() {
  const select = document.getElementById('q-course-id');
  if (!select) return;
  const courses = await fetchCloudCourses();
  if (!courses || courses.length === 0) {
    select.innerHTML = '<option value="">لا توجد حصص أو امتحانات منشورة بعد</option>';
    return;
  }
  select.innerHTML = '<option value="">-- اختر الحصة أو الامتحان --</option>' + 
    courses.map(c => {
      const isExamOnly = c.video === '__EXAM_ONLY__';
      const prefix = isExamOnly ? '📝 امتحان عام:' : '🎥 حصة:';
      return `<option value="${c.id}">${prefix} ${c.title} (${c.grade})</option>`;
    }).join('');
}
loadCoursesDropdown();

// 1. إضافة كورس / حصة جديدة + رابط مذكرة PDF اختياري
const addCourseForm = document.getElementById('add-course-form');
if (addCourseForm) {
  addCourseForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = addCourseForm.querySelector('button[type="submit"]');
    btn.innerText = "جاري النشر أونلاين...";
    btn.disabled = true;

    const cleanVideo = normalizeVideoUrl(document.getElementById('c-video').value);
    const pdfInput = document.getElementById('c-pdf');
    const cleanPdf = pdfInput ? normalizePdfUrl(pdfInput.value) : '';

    // دمج رابط الفيديو والمذكرة بدون الحاجة لتعديل أعمدة Supabase
    const storedMedia = cleanPdf ? `${cleanVideo}|PDF|${cleanPdf}` : cleanVideo;

    const { error } = await cloudDB.from('courses').insert([{
      title: document.getElementById('c-title').value.trim(),
      stage: document.getElementById('c-stage').value,
      grade: document.getElementById('c-grade').value.trim(),
      price: parseInt(document.getElementById('c-price').value) || 0,
      video: storedMedia
    }]);

    btn.innerText = "نشر الكورس على المنصة";
    btn.disabled = false;

    if (error) {
      alert('❌ حدث خطأ أثناء النشر: ' + error.message);
    } else {
      alert('✅ تم نشر الحصة بنجاح! ستظهر الآن عند جميع الطلاب.');
      addCourseForm.reset();
      loadCoursesDropdown();
      if (typeof loadAdminCoursesList === 'function') loadAdminCoursesList();
    }
  });
}

// 1-ب. إنشاء امتحان عام مستقل (حتى لو مفيش حصص)
const addExamForm = document.getElementById('add-standalone-exam-form');
if (addExamForm) {
  addExamForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = addExamForm.querySelector('button[type="submit"]');
    btn.innerText = "جاري إنشاء الامتحان...";
    btn.disabled = true;

    const { data, error } = await cloudDB.from('courses').insert([{
      title: document.getElementById('e-title').value.trim(),
      stage: document.getElementById('e-stage').value,
      grade: document.getElementById('e-grade').value.trim(),
      price: parseInt(document.getElementById('e-price').value) || 0,
      video: '__EXAM_ONLY__'
    }]).select();

    btn.innerText = "إنشاء الامتحان العام";
    btn.disabled = false;

    if (error) {
      alert('❌ حدث خطأ أثناء إنشاء الامتحان: ' + error.message);
    } else {
      alert('✅ تم إنشاء الامتحان العام! اختره الآن من قائمة (إضافة سؤال للامتحان) لإضافة أسئلته.');
      addExamForm.reset();
      await loadCoursesDropdown();
      if (data && data[0]) {
        document.getElementById('q-course-id').value = data[0].id;
      }
      if (typeof loadAdminCoursesList === 'function') loadAdminCoursesList();
    }
  });
}

// 2. إضافة سؤال جديد (صورة من الجهاز أو رابط + نص اختياري)
const addQForm = document.getElementById('add-question-form');
if (addQForm) {
  // معاينة الصورة قبل الرفع
  const fileInput = document.getElementById('q-image-file');
  const previewBox = document.getElementById('q-image-preview');
  if (fileInput && previewBox) {
    fileInput.addEventListener('change', async () => {
      if (fileInput.files && fileInput.files[0]) {
        try {
          const compressed = await compressImageFile(fileInput.files[0]);
          previewBox.innerHTML = `<img src="${compressed}" style="max-height:160px; border-radius:8px; margin-top:8px; border:1px solid #cbd5e1;">`;
        } catch (err) {
          previewBox.innerHTML = '';
        }
      } else {
        previewBox.innerHTML = '';
      }
    });
  }

  addQForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const courseId = parseInt(document.getElementById('q-course-id').value);
    if (!courseId) {
      alert('⚠️ يرجى اختيار الحصة أو الامتحان أولاً!');
      return;
    }

    const qText = document.getElementById('q-text').value.trim();
    const qImgUrlInput = document.getElementById('q-image-url');
    const qImgFileInput = document.getElementById('q-image-file');

    let finalImage = '';
    const btn = addQForm.querySelector('button[type="submit"]');
    btn.innerText = "جاري تجهيز وحفظ السؤال...";
    btn.disabled = true;

    try {
      if (qImgFileInput && qImgFileInput.files && qImgFileInput.files[0]) {
        finalImage = await compressImageFile(qImgFileInput.files[0]);
      } else if (qImgUrlInput && qImgUrlInput.value.trim()) {
        let rawImgUrl = qImgUrlInput.value.trim();
        if (rawImgUrl.includes('https://google.com')) {
          const dId = extractGoogleDriveId(rawImgUrl);
          if (dId) rawImgUrl = `https://googleusercontent.com{dId}`;
        }
        finalImage = rawImgUrl;
      }

      if (!qText && !finalImage) {
        alert('⚠️ يرجى كتابة نص السؤال أو رفع صورة للسؤال!');
        btn.innerText = "إضافة السؤال للامتحان";
        btn.disabled = false;
        return;
      }

      // دمج الصورة والنص في عمود السؤال بدون أي تغيير في قاعدة البيانات
      const packedQuestion = finalImage 
        ? (qText ? `[IMG:${finalImage}]\n${qText}` : `[IMG:${finalImage}]`)
        : qText;

      const { error } = await cloudDB.from('questions').insert([{
        course_id: courseId,
        q: packedQuestion,
        opt1: document.getElementById('opt1').value.trim(),
        opt2: document.getElementById('opt2').value.trim(),
        opt3: document.getElementById('opt3').value.trim(),
        opt4: document.getElementById('opt4').value.trim(),
        correct: parseInt(document.getElementById('q-correct').value) - 1
      }]);

      btn.innerText = "إضافة السؤال للامتحان";
      btn.disabled = false;

      if (error) {
        alert('❌ حدث خطأ: ' + error.message);
      } else {
        alert('✅ تمت إضافة السؤال بنجاح!');
        addQForm.reset();
        if (previewBox) previewBox.innerHTML = '';
        document.getElementById('q-course-id').value = courseId;
      }
    } catch (err) {
      btn.innerText = "إضافة السؤال للامتحان";
      btn.disabled = false;
      alert('❌ حدث خطأ أثناء معالجة الصورة: ' + err.message);
    }
  });
}

