import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { 
    getAuth, 
    GoogleAuthProvider, 
    signInWithPopup, 
    signInWithRedirect, 
    getRedirectResult, 
    onAuthStateChanged, 
    signOut 
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { 
    getDatabase, 
    ref, 
    set, 
    push, 
    onValue, 
    update, 
    remove, 
    get 
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import { 
    getStorage, 
    ref as storageRef, 
    uploadBytes, 
    getDownloadURL 
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js";

// إعدادات Firebase الخاصة بك
const firebaseConfig = {
  apiKey: "AIzaSyDT2mRJMIMIIZcmSpHgxP8-2jbEqxi67cA",
  authDomain: "zeus-5f91e.firebaseapp.com",
  databaseURL: "https://zeus-5f91e-default-rtdb.firebaseio.com",
  projectId: "zeus-5f91e",
  storageBucket: "zeus-5f91e.firebasestorage.app",
  messagingSenderId: "999287426792",
  appId: "1:999287426792:web:404176f96c9c812d62435d",
  measurementId: "G-YNC32L05HV"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);
const storage = getStorage(app);

const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: "select_account" });

let currentUser = null;
let currentUserData = null;
let currentChatId = "global_group";
let unsubscribeChat = null;
let isAdminUnlocked = false;
let soundEnabled = true;
let initialLoadDone = false;

// عناصر الواجهة
const authScreen = document.getElementById("auth-screen");
const appScreen = document.getElementById("app-screen");
const bannedScreen = document.getElementById("banned-screen");
const messagesContainer = document.getElementById("messages-container");
const messageInput = document.getElementById("message-input");
const authStatusMsg = document.getElementById("auth-status-msg");
const loginBtn = document.getElementById("google-login-btn");

function showAuthError(error) {
    console.error("Auth Error:", error);
    authStatusMsg.classList.remove("hidden");
    const currentHost = window.location.hostname || "localhost";
    
    if (error.code === "auth/unauthorized-domain") {
        authStatusMsg.innerHTML = `
            <strong>النطاق غير مصرح به في Firebase!</strong><br>
            اذهب إلى لوحة تحكم Firebase:<br>
            Authentication &gt; Settings &gt; Authorized domains<br>
            وأضف هذا النطاق: <b dir="ltr">${currentHost}</b>
        `;
    } else if (error.code === "auth/operation-not-allowed") {
        authStatusMsg.innerHTML = `
            <strong>تسجيل الدخول بجوجل غير مفعّل!</strong><br>
            اذهب إلى Firebase Console &gt; Authentication &gt; Sign-in method وقم بتفعيل <b>Google</b>.
        `;
    } else if (error.code === "auth/popup-closed-by-user") {
        authStatusMsg.textContent = "تم إغلاق نافذة تسجيل الدخول قبل إتمام العملية.";
    } else {
        authStatusMsg.innerHTML = `خطأ في تسجيل الدخول (${error.code || "غير معروف"}):<br>${error.message}`;
    }
}

// معالجة نتيجة تسجيل الدخول بالتحويل (Redirect) إن وجدت
getRedirectResult(auth).catch((error) => {
    if (error) showAuthError(error);
});

// زر تسجيل الدخول بجوجل
loginBtn.addEventListener("click", async () => {
    if (window.location.protocol === "file:") {
        authStatusMsg.classList.remove("hidden");
        authStatusMsg.innerHTML = `
            <strong>تنبيه:</strong> لا يمكن تسجيل الدخول بجوجل عند فتح الملف مباشرة من الجهاز (file://).<br>
            ارفع الملفات على <b>GitHub Pages</b> أو افتحها عبر خادم محلي (http://localhost).
        `;
        return;
    }

    authStatusMsg.classList.add("hidden");
    loginBtn.disabled = true;
    loginBtn.innerHTML = `<i class="fas fa-spinner fa-spin"></i> جاري الاتصال بجوجل...`;

    try {
        await signInWithPopup(auth, provider);
    } catch (error) {
        if (error.code === "auth/popup-blocked" || error.code === "auth/cancelled-popup-request") {
            try {
                await signInWithRedirect(auth, provider);
            } catch (redirectError) {
                showAuthError(redirectError);
            }
        } else {
            showAuthError(error);
        }
    } finally {
        loginBtn.disabled = false;
        loginBtn.innerHTML = `<i class="fab fa-google"></i> تسجيل الدخول عبر جوجل`;
    }
});

// تسجيل الخروج
const handleLogout = () => signOut(auth);
document.getElementById("logout-btn").addEventListener("click", handleLogout);
document.getElementById("banned-logout-btn").addEventListener("click", handleLogout);

// نغمة الإشعار الصوتية المدمجة
function playNotificationSound() {
    if (!soundEnabled) return;
    try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(587.33, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.12);
        gain.gain.setValueAtTime(0.15, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.3);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.3);
    } catch (e) {}
}

// زر كتم/تفعيل الصوت
const soundToggleBtn = document.getElementById("sound-toggle-btn");
soundToggleBtn.addEventListener("click", () => {
    soundEnabled = !soundEnabled;
    soundToggleBtn.innerHTML = soundEnabled 
        ? '<i class="fas fa-volume-up"></i>' 
        : '<i class="fas fa-volume-mute" style="color:#ff2a6d;"></i>';
});

// مراقبة حالة المستخدم
onAuthStateChanged(auth, async (user) => {
    if (user) {
        currentUser = user;
        const userRef = ref(db, `users/${user.uid}`);
        
        try {
            const snapshot = await get(userRef);
            if (!snapshot.exists()) {
                await set(userRef, {
                    uid: user.uid,
                    name: user.displayName || "عضو Zeus",
                    email: user.email || "",
                    photo: user.photoURL || "https://via.placeholder.com/45",
                    banned: false,
                    joinedGroup: true,
                    lastSeen: Date.now()
                });
            }
        } catch (dbErr) {
            authStatusMsg.classList.remove("hidden");
            authStatusMsg.innerHTML = `
                <strong>خطأ في قاعدة البيانات (Realtime Database):</strong><br>
                تأكد من تفعيل Realtime Database وضبط القواعد (Rules) لتسمح بالقراءة والكتابة.<br>
                (${dbErr.message})
            `;
            return;
        }

        onValue(userRef, (snap) => {
            const data = snap.val();
            if (!data) {
                signOut(auth);
                return;
            }
            currentUserData = data;
            if (data.banned) {
                authScreen.classList.add("hidden");
                appScreen.classList.add("hidden");
                bannedScreen.classList.remove("hidden");
            } else {
                bannedScreen.classList.add("hidden");
                authScreen.classList.add("hidden");
                appScreen.classList.remove("hidden");
                initAppUI(data);
            }
        });
    } else {
        currentUser = null;
        currentUserData = null;
        appScreen.classList.add("hidden");
        bannedScreen.classList.add("hidden");
        authScreen.classList.remove("hidden");
    }
});

let uiInitialized = false;
function initAppUI(userData) {
    document.getElementById("my-avatar").src = userData.photo || "https://via.placeholder.com/45";
    document.getElementById("my-name").textContent = userData.name;
    
    if (!uiInitialized) {
        uiInitialized = true;
        loadUsersList();
        switchChat("global_group", "الجروب العام (Repo Group)", "يضم جميع أعضاء البرنامج");
    }
}

// تحميل قائمة المستخدمين
function loadUsersList() {
    const usersRef = ref(db, "users");
    onValue(usersRef, (snapshot) => {
        const usersContainer = document.getElementById("users-container");
        const adminUsersContainer = document.getElementById("admin-users-container");
        usersContainer.innerHTML = "";
        adminUsersContainer.innerHTML = "";

        let count = 0;
        snapshot.forEach((child) => {
            const u = child.val();
            count++;

            if (currentUser && u.uid !== currentUser.uid && !u.banned) {
                const card = document.createElement("div");
                card.className = "chat-card";
                card.innerHTML = `
                    <img src="${u.photo || 'https://via.placeholder.com/42'}" alt="">
                    <div class="chat-info">
                        <h4>${u.name}</h4>
                        <p>محادثة خاصة</p>
                    </div>
                `;
                card.onclick = () => {
                    document.querySelectorAll(".chat-card").forEach(c => c.classList.remove("active"));
                    card.classList.add("active");
                    const privateId = [currentUser.uid, u.uid].sort().join("_");
                    switchChat(privateId, u.name, "محادثة خاصة");
                };
                usersContainer.appendChild(card);
            }

            const adminRow = document.createElement("div");
            adminRow.className = "admin-user-row";
            adminRow.innerHTML = `
                <div>
                    <strong>${u.name}</strong> <br>
                    <small style="color:#b892ff">${u.email}</small>
                </div>
                <div>
                    ${u.banned 
                        ? `<button class="unban-btn" onclick="toggleBan('${u.uid}', false)">رفع الحظر</button>`
                        : `<button class="ban-btn" onclick="toggleBan('${u.uid}', true)">حظر</button>`
                    }
                    <button class="del-btn" onclick="deleteUserAccount('${u.uid}')">حذف</button>
                </div>
            `;
            adminUsersContainer.appendChild(adminRow);
        });
        document.getElementById("total-users-count").textContent = count;
    });
}

// التبديل للجروب العام
document.getElementById("btn-global-chat").addEventListener("click", (e) => {
    document.querySelectorAll(".chat-card").forEach(c => c.classList.remove("active"));
    e.currentTarget.classList.add("active");
    switchChat("global_group", "الجروب العام (Repo Group)", "يضم جميع أعضاء البرنامج");
});

function switchChat(chatId, title, desc) {
    if (unsubscribeChat) {
        unsubscribeChat();
    }
    currentChatId = chatId;
    initialLoadDone = false;
    document.getElementById("current-chat-name").textContent = title;
    document.getElementById("current-chat-desc").textContent = desc;
    messagesContainer.innerHTML = "";

    const msgsRef = ref(db, `messages/${chatId}`);
    let prevCount = 0;

    unsubscribeChat = onValue(msgsRef, (snapshot) => {
        if (currentChatId !== chatId) return;
        messagesContainer.innerHTML = "";
        const msgs = [];
        snapshot.forEach((child) => {
            msgs.push({ key: child.key, ...child.val() });
        });

        if (initialLoadDone && msgs.length > prevCount) {
            const lastMsg = msgs[msgs.length - 1];
            if (lastMsg && lastMsg.senderId !== currentUser.uid) {
                playNotificationSound();
            }
        }
        prevCount = msgs.length;
        initialLoadDone = true;

        msgs.forEach((m) => renderMessage(m));
        messagesContainer.scrollTop = messagesContainer.scrollHeight;
    });
}

// عرض الرسالة مع خيار الحذف
function renderMessage(msg) {
    const isMine = msg.senderId === currentUser.uid;
    const canDelete = isMine || isAdminUnlocked;
    const div = document.createElement("div");
    div.className = `message-card ${isMine ? "mine" : ""}`;

    let contentHTML = "";
    if (msg.type === "text") {
        contentHTML = `<p>${escapeHTML(msg.text)}</p>`;
    } else if (msg.type === "image") {
        contentHTML = `<img src="${msg.mediaUrl}" alt="صورة">`;
    } else if (msg.type === "video") {
        contentHTML = `<video src="${msg.mediaUrl}" controls></video>`;
    } else if (msg.type === "audio") {
        contentHTML = `<audio src="${msg.mediaUrl}" controls></audio>`;
    }

    div.innerHTML = `
        <div class="msg-header">
            <span class="msg-sender">${isMine ? "أنت" : escapeHTML(msg.senderName)}</span>
            ${canDelete ? `<button class="msg-delete-btn" title="حذف الرسالة" onclick="deleteMessage('${msg.key}')"><i class="fas fa-trash"></i></button>` : ""}
        </div>
        ${contentHTML}
    `;
    messagesContainer.appendChild(div);
}

function escapeHTML(str) {
    if (!str) return "";
    return str.replace(/[&<>'"]/g, tag => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'
    }[tag]));
}

window.deleteMessage = (msgKey) => {
    if (confirm("هل تريد حذف هذه الرسالة؟")) {
        remove(ref(db, `messages/${currentChatId}/${msgKey}`));
    }
};

// إرسال رسالة نصية
function sendTextMessage() {
    const text = messageInput.value.trim();
    if (!text || !currentUser) return;

    push(ref(db, `messages/${currentChatId}`), {
        senderId: currentUser.uid,
        senderName: (currentUserData && currentUserData.name) || currentUser.displayName,
        type: "text",
        text: text,
        timestamp: Date.now()
    });
    messageInput.value = "";
}

document.getElementById("send-btn").addEventListener("click", sendTextMessage);
messageInput.addEventListener("keypress", (e) => {
    if (e.key === "Enter") sendTextMessage();
});

// رفع صور وفيديو وملفات صوتية
const fileInput = document.getElementById("file-input");
document.getElementById("attach-btn").addEventListener("click", () => fileInput.click());

fileInput.addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    let type = "image";
    if (file.type.startsWith("video/")) type = "video";
    else if (file.type.startsWith("audio/")) type = "audio";

    await uploadMediaAndSend(file, type);
    fileInput.value = "";
});

async function uploadMediaAndSend(fileBlob, type) {
    try {
        const fileRef = storageRef(storage, `chat_media/${currentChatId}/${Date.now()}_${fileBlob.name || 'voice.webm'}`);
        await uploadBytes(fileRef, fileBlob);
        const url = await getDownloadURL(fileRef);

        push(ref(db, `messages/${currentChatId}`), {
            senderId: currentUser.uid,
            senderName: (currentUserData && currentUserData.name) || currentUser.displayName,
            type: type,
            mediaUrl: url,
            timestamp: Date.now()
        });
    } catch (err) {
        alert("فشل رفع الملف. تأكد من تفعيل Firebase Storage وضبط قواعد الحماية: " + err.message);
    }
}

// تسجيل الرسائل الصوتية
let mediaRecorder;
let audioChunks = [];
const recordBtn = document.getElementById("record-btn");

recordBtn.addEventListener("click", async () => {
    if (!mediaRecorder || mediaRecorder.state === "inactive") {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            mediaRecorder = new MediaRecorder(stream);
            audioChunks = [];

            mediaRecorder.ondataavailable = (e) => audioChunks.push(e.data);
            mediaRecorder.onstop = async () => {
                const audioBlob = new Blob(audioChunks, { type: "audio/webm" });
                await uploadMediaAndSend(audioBlob, "audio");
                stream.getTracks().forEach(track => track.stop());
            };

            mediaRecorder.start();
            recordBtn.classList.add("recording");
        } catch (err) {
            alert("يرجى السماح بالوصول للميكروفون لتسجيل رسالة صوتية.");
        }
    } else {
        mediaRecorder.stop();
        recordBtn.classList.remove("recording");
    }
});

// ==========================================
// تعديل الملف الشخصي
// ==========================================
const profileModal = document.getElementById("profile-modal");
const avatarFileInput = document.getElementById("avatar-file-input");
let selectedAvatarFile = null;

document.getElementById("edit-profile-btn").addEventListener("click", () => {
    if (!currentUserData) return;
    document.getElementById("edit-name-input").value = currentUserData.name;
    document.getElementById("edit-avatar-preview").src = currentUserData.photo || "https://via.placeholder.com/80";
    selectedAvatarFile = null;
    profileModal.classList.remove("hidden");
});

document.getElementById("close-profile-btn").addEventListener("click", () => profileModal.classList.add("hidden"));
document.getElementById("change-avatar-btn").addEventListener("click", () => avatarFileInput.click());

avatarFileInput.addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (file) {
        selectedAvatarFile = file;
        document.getElementById("edit-avatar-preview").src = URL.createObjectURL(file);
    }
});

document.getElementById("save-profile-btn").addEventListener("click", async () => {
    const newName = document.getElementById("edit-name-input").value.trim();
    if (!newName) return alert("يرجى إدخال الاسم.");

    const saveBtn = document.getElementById("save-profile-btn");
    saveBtn.disabled = true;
    saveBtn.textContent = "جاري الحفظ...";

    try {
        let photoUrl = currentUserData.photo;
        if (selectedAvatarFile) {
            const avatarRef = storageRef(storage, `avatars/${currentUser.uid}_${Date.now()}`);
            await uploadBytes(avatarRef, selectedAvatarFile);
            photoUrl = await getDownloadURL(avatarRef);
        }

        await update(ref(db, `users/${currentUser.uid}`), {
            name: newName,
            photo: photoUrl
        });
        profileModal.classList.add("hidden");
    } catch (err) {
        alert("حدث خطأ أثناء حفظ التغييرات: " + err.message);
    } finally {
        saveBtn.disabled = false;
        saveBtn.textContent = "حفظ التغييرات";
    }
});

// ==========================================
// لوحة تحكم المطور (Admin Panel)
// ==========================================
const adminModal = document.getElementById("admin-modal");
document.getElementById("admin-open-btn").addEventListener("click", () => adminModal.classList.remove("hidden"));
document.getElementById("close-admin-btn").addEventListener("click", () => adminModal.classList.add("hidden"));

document.getElementById("admin-verify-btn").addEventListener("click", () => {
    const pass = document.getElementById("admin-pass-input").value;
    if (pass === "zenfar135792468") {
        isAdminUnlocked = true;
        document.getElementById("admin-login-section").classList.add("hidden");
        document.getElementById("admin-dashboard-section").classList.remove("hidden");
        // إعادة تحميل الرسائل لإظهار أزرار حذف المطور
        switchChat(
            currentChatId, 
            document.getElementById("current-chat-name").textContent, 
            document.getElementById("current-chat-desc").textContent
        );
    } else {
        alert("كلمة المرور غير صحيحة!");
    }
});

document.getElementById("clear-current-chat-btn").addEventListener("click", () => {
    if (confirm("هل أنت متأكد من مسح جميع الرسائل في هذه المحادثة نهائياً؟")) {
        remove(ref(db, `messages/${currentChatId}`));
    }
});

window.toggleBan = (uid, status) => {
    update(ref(db, `users/${uid}`), { banned: status });
};

window.deleteUserAccount = (uid) => {
    if (confirm("هل أنت متأكد من حذف بيانات هذا الحساب نهائياً؟")) {
        remove(ref(db, `users/${uid}`));
    }
};