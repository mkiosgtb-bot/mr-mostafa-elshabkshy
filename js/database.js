
// 1. إعدادات الاتصال بـ Supabase
const SUPABASE_URL = "https://bnkkgjqhtbrtmgeeesdg.supabase.co"; 
const SUPABASE_KEY = "sb_publishable_0Ov4SmgSBwPj5oHv0_kr7A_mwlbtVKO";


// 2. تهيئة الاتصال بقاعدة البيانات السحابية
const cloudDB = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

// 3. دالة جلب الكورسات والامتحانات للطلاب
async function fetchCloudCourses() {
  const { data, error } = await cloudDB
    .from('courses')
    .select('*')
    .order('id', { ascending: false });
  if (error) {
    console.error("خطأ في جلب الكورسات:", error);
    return [];
  }
  return data;
}

// 4. دالة جلب أسئلة الامتحان للطلاب
async function fetchCloudQuestions() {
  const { data, error } = await cloudDB
    .from('questions')
    .select('*')
    .order('id', { ascending: true });
  if (error) {
    console.error("خطأ في جلب الأسئلة:", error);
    return [];
  }
  return data;
}

// 5. حماية صفحة الأدمن
async function protectAdmin() {
  if(window.location.pathname.includes('admin.html')){
    const { data: { user } } = await cloudDB.auth.getUser();
    const MY_ADMIN_UID = "291c4bf7-6929-4346-96f3-a7bc595b5080";

    if(user && user.id === MY_ADMIN_UID){
      return;
    }
    alert("غير مسموح بالدخول! هذه الصفحة للأدمن فقط.");
    window.location.href = "login.html";
  }
}
protectAdmin();

// 6. تسجيل دخول الأدمن
async function adminLogin() {
  const email = prompt("ادخل ايميل الادمن");
  const password = prompt("ادخل باسورد الادمن");

  if(email && password){
    const { data, error } = await cloudDB.auth.signInWithPassword({
      email: email,
      password: password
    });

    if(error){
      alert("بيانات الدخول غير صحيحة!");
    } else {
      window.location.href = "admin.html";
    }
  }
}

// 7. توليد أكواد جديدة من لوحة الأدمن
async function createAdminCodes(count = 1) {
  const { data, error } = await cloudDB.rpc('generate_new_codes', {
    count_num: count
  });
  if (error) {
    console.error("خطأ في توليد الأكواد:", error);
    alert("حدث خطأ: " + error.message);
    return [];
  }
  return data;
}

// 8. التحقق من الكود وتفعيله برقم الطالب والمرحلة على السيرفر
async function verifyCodeFromCloud(userCode, studentPhone, stageName) {
  const { data, error } = await cloudDB.rpc('check_code', {
    user_code: userCode.trim().toUpperCase(),
    p_phone: studentPhone || null,
    p_stage: stageName || null
  });
  if (error) {
    console.error("خطأ في التحقق من الكود:", error);
    return false;
  }
  return data === true;
}

// 9. فحص صلاحية اشتراك الـ 30 يوم من السيرفر
async function isStageSubscribedCloud(studentPhone, stageName) {
  if (!studentPhone || !stageName) return false;
  const { data, error } = await cloudDB.rpc('check_student_subscription', {
    p_phone: studentPhone,
    p_stage: stageName
  });
  if (error) {
    console.error("خطأ في فحص الاشتراك:", error);
    return false;
  }
  return data === true;
}

// 10. حذف كورس أو امتحان من قاعدة البيانات (للأدمن فقط)
async function deleteCloudCourse(courseId) {
  // حذف الأسئلة المرتبطة أولاً إن وجدت
  await cloudDB.from('questions').delete().eq('course_id', courseId);

  const { error } = await cloudDB
    .from('courses')
    .delete()
    .eq('id', courseId);

  if (error) {
    console.error("خطأ في حذف الكورس:", error);
    alert("حدث خطأ أثناء الحذف: " + error.message);
    return false;
  }
  return true;
}

// 11. جلب قائمة أرقام الطلاب المشتركين (للأدمن فقط)
async function fetchSubscribedStudents() {
  const { data, error } = await cloudDB.rpc('get_subscribed_students');
  if (error) {
    console.error("خطأ في جلب المشتركين:", error);
    return [];
  }
  return data;
}

// 12. حذف مشترك من قائمة الأرقام (للأدمن فقط)
async function deleteSubscribedStudentCloud(code) {
  const { error } = await cloudDB.rpc('delete_subscribed_student', {
    target_code: code
  });
  if (error) {
    console.error("خطأ في حذف المشترك:", error);
    alert("حدث خطأ أثناء الحذف: " + error.message);
    return false;
  }
  return true;
}

// 13. فحص هل الطالب امتحن هذه الحصة مسبقاً
async function checkStudentExamResult(studentPhone, courseId) {
  const { data, error } = await cloudDB
    .from('exam_results')
    .select('*')
    .eq('student_phone', studentPhone)
    .eq('course_id', courseId)
    .maybeSingle();

  if (error) {
    console.error("خطأ في فحص نتيجة الامتحان:", error);
    return null;
  }
  return data;
}

// 14. حفظ نتيجة الطالب في قاعدة البيانات
async function submitStudentExamResult(resultObj) {
  const { error } = await cloudDB
    .from('exam_results')
    .insert([resultObj]);

  if (error) {
    console.error("خطأ في حفظ النتيجة:", error);
    return false;
  }
  return true;
}

// 15. جلب جميع درجات الطلاب للمستر
async function fetchAllExamResults() {
  const { data, error } = await cloudDB
    .from('exam_results')
    .select('*')
    .order('submitted_at', { ascending: false });

  if (error) {
    console.error("خطأ في جلب الدرجات:", error);
    return [];
  }
  return data;
}

// 16. حذف نتيجة طالب للسماح له بإعادة الامتحان (للأدمن فقط)
async function deleteExamResultCloud(resultId) {
  const { error } = await cloudDB
    .from('exam_results')
    .delete()
    .eq('id', resultId);

  if (error) {
    console.error("خطأ في حذف النتيجة:", error);
    alert("حدث خطأ أثناء الحذف: " + error.message);
    return false;
  }
  return true;
}
