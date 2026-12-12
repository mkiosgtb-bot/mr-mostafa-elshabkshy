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
  const aiSelect = document.getElementById('ai-course-id');
  const courses = await fetchCloudCourses();
  
  const optionsHtml = (!courses || courses.length === 0)
    ? '<option value="">لا توجد حصص أو امتحانات منشورة بعد</option>'
    : '<option value="">-- اختر الحصة أو الامتحان --</option>' + 
      courses.map(c => {
        const isExamOnly = (c.video || '').startsWith('__EXAM_ONLY__');
        const prefix = isExamOnly ? '📝 امتحان عام:' : '🎥 حصة:';
        return `<option value="${c.id}">${prefix} ${c.title} (${c.grade})</option>`;
      }).join('');

  if (select) select.innerHTML = optionsHtml;
  if (aiSelect) aiSelect.innerHTML = optionsHtml;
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

    const durationInput = document.getElementById('e-duration');
    const durationVal = durationInput ? parseInt(durationInput.value) : 0;
    const storedExamFlag = (durationVal && durationVal > 0) 
      ? `__EXAM_ONLY__|TIME|${durationVal}` 
      : '__EXAM_ONLY__';

    const { data, error } = await cloudDB.from('courses').insert([{
      title: document.getElementById('e-title').value.trim(),
      stage: document.getElementById('e-stage').value,
      grade: document.getElementById('e-grade').value.trim(),
      price: parseInt(document.getElementById('e-price').value) || 0,
      video: storedExamFlag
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
let extractedQuestionsData = [];

// استرجاع مفتاح API المحفوظ في المتصفح تلقائياً
const apiKeyInput = document.getElementById('gemini-api-key');
if (apiKeyInput) {
  apiKeyInput.value = localStorage.getItem('gemini_api_key') || '';
  apiKeyInput.addEventListener('change', () => {
    localStorage.setItem('gemini_api_key', apiKeyInput.value.trim());
  });
}

// تحويل الصورة إلى Base64 بجودة عالية لقراءة النصوص بوضوح
function imageToBase64ForAI(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxDim = 1600;
        let w = img.width, h = img.height;
        if (w > maxDim || h > maxDim) {
          if (w > h) { h = Math.round((h * maxDim) / w); w = maxDim; }
          else { w = Math.round((w * maxDim) / h); h = maxDim; }
        }
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
        resolve(dataUrl.split(',')[1]);
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function extractExamFromImage() {
  const apiKey = document.getElementById('gemini-api-key').value.trim();
  const fileInput = document.getElementById('ai-exam-image');
  const btn = document.getElementById('ai-extract-btn');

  if (!apiKey) {
    alert('⚠️ يرجى إدخال مفتاح Gemini API أولاً!');
    return;
  }
  localStorage.setItem('gemini_api_key', apiKey);

  if (!fileInput || !fileInput.files || !fileInput.files[0]) {
    alert('⚠️ يرجى اختيار أو تصوير ورقة الأسئلة أولاً!');
    return;
  }

  btn.disabled = true;
  btn.innerText = '⏳ جاري قراءة الورقة واستخراج الأسئلة والشرح...';

  try {
    const base64Image = await imageToBase64ForAI(fileInput.files[0]);

    const promptText = `أنت مساعد خبير للمعلمين. استخرج جميع أسئلة الاختيار من متعدد الموجودة في هذه الصورة بدقة تامة.
قواعد مهمة جداً:
1. استخرج نص كل سؤال، والأربعة اختيارات الخاصة به (بدون حروف أ، ب، ج، د في بداية الاختيار).
2. حدد رقم الإجابة الصحيحة (correctIndex) من 0 إلى 3 (حيث 0 للاختيار الأول، 1 للثاني، 2 للثالث، 3 للرابع). إذا كان هناك دائرة أو خط أو علامة على إجابة في الصورة فاعتمدها هي الصحيحة، وإلا فقم بحل السؤال علمياً وحدد الإجابة الصحيحة.
3. اكتب شرحاً مبسطاً وواضحاً في سطر أو سطرين (explanation) يوضح للطالب خطوات الحل أو سبب اختيار هذه الإجابة الصحيحة.
4. أرجع النتيجة بصيغة JSON Array فقط بدون أي كلام إضافي أو علامات markdown، بهذا الشكل الدقيق:
[
  {
    "question": "نص السؤال",
    "options": ["الاختيار 1", "الاختيار 2", "الاختيار 3", "الاختيار 4"],
    "correctIndex": 0,
    "explanation": "شرح مبسط لسبب صحة الإجابة"
  }
]`;

const baseUrl = "https://generativelanguage.googleapis.com";
const modelPath = "/v1beta/models/gemini-3.5-flash-lite:generateContent?key=";

const apiUrl = baseUrl + modelPath + apiKey;
const response = await fetch(apiUrl, {


      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{
          parts: [
            { text: promptText },
            { inline_data: { mime_type: 'image/jpeg', data: base64Image } }
          ]
        }],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: "application/json"
        }
      })
    });

    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.error?.message || 'فشل الاتصال بخدمة الذكاء الاصطناعي');
    }

    const rawText = result.candidates[0].content.parts[0].text;
    const cleanJson = rawText.replace(/```json|```/g, '').trim();
    extractedQuestionsData = JSON.parse(cleanJson);

    if (!Array.isArray(extractedQuestionsData) || extractedQuestionsData.length === 0) {
      throw new Error('لم يتم العثور على أسئلة واضحة في الصورة.');
    }

    renderExtractedQuestionsPreview();
  } catch (err) {
    alert('❌ حدث خطأ: ' + err.message);
  } finally {
    btn.disabled = false;
    btn.innerText = '✨ استخراج الأسئلة والإجابات والشرح الآن';
  }
}

function renderExtractedQuestionsPreview() {
  const container = document.getElementById('ai-extracted-container');
  const list = document.getElementById('ai-questions-list');
  const countSpan = document.getElementById('ai-q-count');

  countSpan.innerText = extractedQuestionsData.length;
  container.style.display = 'block';

  list.innerHTML = extractedQuestionsData.map((q, idx) => {
    const opts = q.options || ['', '', '', ''];
    return `
      <div style="background:#fff; border:1px solid #cbd5e1; border-radius:8px; padding:12px; margin-bottom:12px;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
          <strong style="color:#2563eb;">السؤال رقم (${idx + 1})</strong>
          <button type="button" onclick="removeExtractedQuestion(${idx})" style="background:#fee2e2; color:#dc2626; border:none; border-radius:4px; padding:2px 8px; cursor:pointer; font-size:12px;">حذف السؤال</button>
        </div>
        <input type="text" id="ai_q_${idx}" value="${(q.question || '').replace(/"/g, '&quot;')}" style="width:100%; margin-bottom:8px; font-weight:bold;">
        
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px; margin-bottom:8px;">
          <input type="text" id="ai_opt_${idx}_0" value="${(opts[0] || '').replace(/"/g, '&quot;')}" placeholder="الاختيار 1">
          <input type="text" id="ai_opt_${idx}_1" value="${(opts[1] || '').replace(/"/g, '&quot;')}" placeholder="الاختيار 2">
          <input type="text" id="ai_opt_${idx}_2" value="${(opts[2] || '').replace(/"/g, '&quot;')}" placeholder="الاختيار 3">
          <input type="text" id="ai_opt_${idx}_3" value="${(opts[3] || '').replace(/"/g, '&quot;')}" placeholder="الاختيار 4">
        </div>

        <div style="margin-bottom:8px;">
          <label style="font-size:13px; color:#16a34a; font-weight:bold;">✔ الإجابة الصحيحة:</label>
          <select id="ai_cor_${idx}" style="padding:5px; border-radius:6px; border:1px solid #16a34a;">
            <option value="0" ${q.correctIndex == 0 ? 'selected' : ''}>الاختيار الأول (1)</option>
            <option value="1" ${q.correctIndex == 1 ? 'selected' : ''}>الاختيار الثاني (2)</option>
            <option value="2" ${q.correctIndex == 2 ? 'selected' : ''}>الاختيار الثالث (3)</option>
            <option value="3" ${q.correctIndex == 3 ? 'selected' : ''}>الاختيار الرابع (4)</option>
          </select>
        </div>

        <div>
          <label style="font-size:13px; color:#475569;">💡 شرح الإجابة (يظهر للطالب بعد التسليم):</label>
          <textarea id="ai_exp_${idx}" rows="2" style="width:100%; font-size:13px; padding:6px; border:1px solid #cbd5e1; border-radius:6px;">${q.explanation || ''}</textarea>
        </div>
      </div>
    `;
  }).join('');
}

function removeExtractedQuestion(idx) {
  extractedQuestionsData.splice(idx, 1);
  if (extractedQuestionsData.length === 0) {
    document.getElementById('ai-extracted-container').style.display = 'none';
  } else {
    renderExtractedQuestionsPreview();
  }
}

async function saveAllExtractedQuestions() {
  const courseId = parseInt(document.getElementById('ai-course-id').value);
  if (!courseId) {
    alert('⚠️ يرجى اختيار الحصة أو الامتحان من القائمة أعلاه قبل الحفظ!');
    return;
  }

  const btn = document.getElementById('ai-save-all-btn');
  btn.disabled = true;
  btn.innerText = '⏳ جاري حفظ جميع الأسئلة في قاعدة البيانات...';
const rowsToInsert = extractedQuestionsData.map((_, idx) => {
    
  const qText = document.getElementById(`ai_q_${idx}`).value.trim();
    const expText = document.getElementById(`ai_exp_${idx}`).value.trim();
    // دمج شرح الإجابة مع نص السؤال بفاصل ||EXP|| بدون الحاجة لتعديل أعمدة Supabase
    const packedQ = expText ? `${qText} ||EXP|| ${expText}` : qText;

    return {
      course_id: courseId,
      q: packedQ,
      opt1: document.getElementById(`ai_opt_${idx}_0`).value.trim(),
      opt2: document.getElementById(`ai_opt_${idx}_1`).value.trim(),
      opt3: document.getElementById(`ai_opt_${idx}_2`).value.trim(),
      opt4: document.getElementById(`ai_opt_${idx}_3`).value.trim(),
      correct: parseInt(document.getElementById(`ai_cor_${idx}`).value)
    };
  });

  const { error } = await cloudDB.from('questions').insert(rowsToInsert);

  btn.disabled = false;
  btn.innerText = '💾 حفظ جميع الأسئلة في الامتحان دفعة واحدة';

  if (error) {
    alert('❌ حدث خطأ أثناء الحفظ: ' + error.message);
  } else {
    alert(`✅ تم حفظ ${rowsToInsert.length} سؤال بإجاباتهم وشرحهم بنجاح!`);
    extractedQuestionsData = [];
    document.getElementById('ai-extracted-container').style.display = 'none';
    document.getElementById('ai-exam-image').value = '';
  }
}


