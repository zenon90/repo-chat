import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getDatabase, ref, set, push, onValue, update, remove, get } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import { getStorage, ref as storageRef, uploadBytes, getDownloadURL } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-storage.js";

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
provider.setCustomParameters({ prompt: 'select_account' });

let currentUser = null;
let currentUserData = null;
let currentChatId = "global_group";
let isAdminVerified = false;
let officialAdminUid = null;
let soundEnabled = true;
let isInitialLoad = true;
let selectedAvatarFile = null;
let activeMessagesListener = null;

// عناصر الشاشات
const authScreen = document.getElementById("auth-screen");
const appScreen = document.getElementById("app-screen");
const bannedScreen = document.getElementById("banned-screen");
const errorBox = document.getElementById("auth-error-box");

// تنبيه صوتي مدمج
function playNotificationSound() {
    if (!soundEnabled) return;
    try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(587.33, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.12);
        gain.gain.setValueAtTime(0.12, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.25);
    } catch (e) {}
}

// كتم أو تفعيل الصوت
document.getElementById("sound-toggle-btn").addEventListener("click", () => {
    soundEnabled = !soundEnabled;
    document.getElementById("sound-toggle-btn").innerHTML = soundEnabled
        ? '<i class="fas fa-volume-up"></i>'
        : '<i class="fas fa-volume-mute" style="color:#ff2a6d;"></i>';
});

// معالجة أخطاء تسجيل الدخول
function showAuthError(error) {
    errorBox.classList.remove("hidden");
    if (error.code === "auth/unauthorized-domain") {
        errorBox.innerHTML = `<strong>النطاق غير مصرح به:</strong> أضف <code>${window.location.hostname}</code> إلى Authorized domains في Firebase.`;
    } else if (error.code === "auth/operation-not-allowed") {
        errorBox.innerHTML = `<strong>تسجيل الدخول بجوجل غير مفعل:</strong> فعّل Google من Sign-in method في Firebase.`;
    } else {
        errorBox.innerHTML = `<strong>حدث خطأ:</strong> ${error.message}`;
    }
}

getRedirectResult(auth).catch((error) => {
    if (error) showAuthError(error);
});

document.getElementById("google-login-btn").addEventListener("click", async () => {
    errorBox.classList.add("hidden");
    try {
        await signInWithPopup(auth, provider);
    } catch (error) {
        if (error.code === "auth/popup-blocked" || error.code === "auth/cancelled-popup-request") {
            signInWithRedirect(auth, provider).catch(showAuthError);
        } else {
            showAuthError(error);
        }
    }
});

// تسجيل الخروج
function handleLogout() {
    isAdminVerified = false;
    signOut(auth);
}
document.getElementById("logout-btn").addEventListener("click", handleLogout);
document.getElementById("banned-logout-btn").addEventListener("click", handleLogout);

// مراقبة المطور الرسمي في قاعدة البيانات
function watchOfficialAdmin() {
    const adminConfigRef = ref(db, "config/officialAdminUid");
    onValue(adminConfigRef, (snap) => {
        officialAdminUid = snap.val();
        updateAdminVisibility();
    });
}

function updateAdminVisibility() {
    if (!currentUser) return;
    const adminOpenBtn = document.getElementById("admin-open-btn");
    const clearChatBtn = document.getElementById("clear-chat-btn");

    // إذا تم تعيين مطور رسمي بالفعل:
    if (officialAdminUid) {
        if (currentUser.uid === officialAdminUid) {
            // هذا هو حساب المطور الرسمي
            isAdminVerified = true;
            adminOpenBtn.classList.remove("hidden");
            clearChatBtn.classList.remove("hidden");
            document.getElementById("admin-login-section").classList.add("hidden");
            document.getElementById("admin-dashboard-section").classList.remove("hidden");
        } else {
            // أي مستخدم آخر: إخفاء أيقونة المطور تماماً
            isAdminVerified = false;
            adminOpenBtn.classList.add("hidden");
            clearChatBtn.classList.add("hidden");
            document.getElementById("admin-modal").classList.add("hidden");
        }
    } else {
        // لم يتم تسجيل المطور الرسمي بعد، تظهر الأيقونة لإدخال كلمة المرور أول مرة
        adminOpenBtn.classList.remove("hidden");
    }
}

// مراقبة حالة المستخدم
onAuthStateChanged(auth, async (user) => {
    if (user) {
        currentUser = user;
        watchOfficialAdmin();

        const userRef = ref(db, `users/${user.uid}`);
        const snapshot = await get(userRef);

        if (!snapshot.exists()) {
            await set(userRef, {
                uid: user.uid,
                name: user.displayName || "مستخدم جديد",
                email: user.email || "",
                photo: user.photoURL || "https://via.placeholder.com/45",
                banned: false,
                joinedGroup: true,
                lastSeen: Date.now()
            });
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
                updateUserUI(data);
                updateAdminVisibility();
            }
        });

        loadUsersList();
        switchChat("global_group", "الجروب العام (Repo Group)", "يضم جميع أعضاء البرنامج");
    } else {
        currentUser = null;
        currentUserData = null;
        isAdminVerified = false;
        appScreen.classList.add("hidden");
        bannedScreen.classList.add("hidden");
        authScreen.classList.remove("hidden");
    }
});

function updateUserUI(userData) {
    document.getElementById("my-avatar").src = userData.photo || "https://via.placeholder.com/45";
    document.getElementById("my-name").textContent = userData.name;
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
                    <img src="${u.photo || 'https://via.placeholder.com/40'}" alt="">
                    <div class="chat-info">
                        <h4>${u.name}</h4>
                        <p>محادثة خاصة</p>
                    </div>
                `;
                card.addEventListener("click", () => {
                    document.querySelectorAll(".chat-card").forEach(c => c.classList.remove("active"));
                    card.classList.add("active");
                    const privateId = [currentUser.uid, u.uid].sort().join("_");
                    switchChat(privateId, u.name, "محادثة خاصة");
                });
                usersContainer.appendChild(card);
            }

            // صفوف لوحة تحكم المطور
            const adminRow = document.createElement("div");
            adminRow.className = "admin-user-row";

            const infoDiv = document.createElement("div");
            infoDiv.innerHTML = `<strong>${u.name}</strong><br><small style="color:#b892ff">${u.email}</small>`;

            const actionsDiv = document.createElement("div");
            if (u.uid === officialAdminUid) {
                actionsDiv.innerHTML = `<span style="color:#05d5fa; font-size:12px; font-weight:bold;">المطور الرسمي</span>`;
            } else {
                const banBtn = document.createElement("button");
                banBtn.type = "button";
                banBtn.className = u.banned ? "unban-btn" : "ban-btn";
                banBtn.textContent = u.banned ? "رفع الحظر" : "حظر";
                banBtn.addEventListener("click", () => {
                    update(ref(db, `users/${u.uid}`), { banned: !u.banned });
                });

                const delBtn = document.createElement("button");
                delBtn.type = "button";
                delBtn.className = "del-btn";
                delBtn.textContent = "حذف";
                delBtn.addEventListener("click", () => {
                    if (confirm("هل أنت متأكد من حذف بيانات هذا الحساب نهائياً؟")) {
                        remove(ref(db, `users/${u.uid}`));
                    }
                });

                actionsDiv.appendChild(banBtn);
                actionsDiv.appendChild(delBtn);
            }

            adminRow.appendChild(infoDiv);
            adminRow.appendChild(actionsDiv);
            adminUsersContainer.appendChild(adminRow);
        });
        document.getElementById("total-users-count").textContent = count;
    });
}

// التبديل إلى الجروب العام
document.getElementById("btn-global-chat").addEventListener("click", (e) => {
    document.querySelectorAll(".chat-card").forEach(c => c.classList.remove("active"));
    e.currentTarget.classList.add("active");
    switchChat("global_group", "الجروب العام (Repo Group)", "يضم جميع أعضاء البرنامج");
});

function switchChat(chatId, title, desc) {
    currentChatId = chatId;
    isInitialLoad = true;
    document.getElementById("current-chat-name").textContent = title;
    document.getElementById("current-chat-desc").textContent = desc;
    const messagesContainer = document.getElementById("messages-container");
    messagesContainer.innerHTML = "";

    if (activeMessagesListener) {
        activeMessagesListener();
    }

    const msgsRef = ref(db, `messages/${chatId}`);
    activeMessagesListener = onValue(msgsRef, (snapshot) => {
        if (currentChatId !== chatId) return;
        const oldCount = messagesContainer.children.length;
        messagesContainer.innerHTML = "";
        let newCount = 0;
        let lastMsg = null;

        snapshot.forEach((child) => {
            const msgData = child.val();
            renderMessage(child.key, msgData);
            newCount++;
            lastMsg = msgData;
        });

        if (!isInitialLoad && newCount > oldCount && lastMsg && currentUser && lastMsg.senderId !== currentUser.uid) {
            playNotificationSound();
        }
        isInitialLoad = false;
        messagesContainer.scrollTop = messagesContainer.scrollHeight;
    });
}

// عرض الرسالة
function renderMessage(msgKey, msg) {
    if (!currentUser) return;
    const messagesContainer = document.getElementById("messages-container");
    const isMine = msg.senderId === currentUser.uid;
    const div = document.createElement("div");
    div.className = `message-card ${isMine ? "mine" : ""}`;

    const headerDiv = document.createElement("div");
    headerDiv.className = "msg-header";

    const senderSpan = document.createElement("span");
    senderSpan.className = "msg-sender";
    senderSpan.textContent = isMine ? "أنت" : msg.senderName;
    headerDiv.appendChild(senderSpan);

    if (isMine || isAdminVerified) {
        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "msg-del-btn";
        delBtn.title = "حذف الرسالة";
        delBtn.innerHTML = '<i class="fas fa-trash"></i>';
        delBtn.addEventListener("click", () => {
            if (confirm("هل تريد حذف هذه الرسالة؟")) {
                remove(ref(db, `messages/${currentChatId}/${msgKey}`));
            }
        });
        headerDiv.appendChild(delBtn);
    }

    div.appendChild(headerDiv);

    if (msg.type === "text") {
        const p = document.createElement("p");
        p.textContent = msg.text;
        div.appendChild(p);
    } else if (msg.type === "image") {
        const img = document.createElement("img");
        img.src = msg.mediaUrl;
        img.alt = "صورة";
        div.appendChild(img);
    } else if (msg.type === "video") {
        const video = document.createElement("video");
        video.src = msg.mediaUrl;
        video.controls = true;
        div.appendChild(video);
    } else if (msg.type === "audio") {
        const audio = document.createElement("audio");
        audio.src = msg.mediaUrl;
        audio.controls = true;
        div.appendChild(audio);
    }

    messagesContainer.appendChild(div);
}

// إرسال رسالة نصية
function sendTextMessage() {
    const messageInput = document.getElementById("message-input");
    const text = messageInput.value.trim();
    if (!text || !currentUser) return;

    const senderName = (currentUserData && currentUserData.name) ? currentUserData.name : (currentUser.displayName || "مستخدم");
    push(ref(db, `messages/${currentChatId}`), {
        senderId: currentUser.uid,
        senderName: senderName,
        type: "text",
        text: text,
        timestamp: Date.now()
    });
    messageInput.value = "";
}

document.getElementById("send-btn").addEventListener("click", sendTextMessage);
document.getElementById("message-input").addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
        e.preventDefault();
        sendTextMessage();
    }
});

// إرفاق وسائط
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
    if (!currentUser) return;
    try {
        const fileRef = storageRef(storage, `chat_media/${currentChatId}/${Date.now()}_${fileBlob.name || 'voice.webm'}`);
        await uploadBytes(fileRef, fileBlob);
        const url = await getDownloadURL(fileRef);

        const senderName = (currentUserData && currentUserData.name) ? currentUserData.name : (currentUser.displayName || "مستخدم");
        push(ref(db, `messages/${currentChatId}`), {
            senderId: currentUser.uid,
            senderName: senderName,
            type: type,
            mediaUrl: url,
            timestamp: Date.now()
        });
    } catch (err) {
        alert("تعذر رفع الملف: تأكد من تفعيل Storage في Firebase. " + err.message);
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
// تعديل الملف الشخصي وتغيير الصورة
// ==========================================
const profileModal = document.getElementById("profile-modal");
const avatarFileInput = document.getElementById("avatar-file-input");

document.getElementById("profile-open-btn").addEventListener("click", () => {
    if (!currentUserData) return;
    selectedAvatarFile = null;
    document.getElementById("edit-name-input").value = currentUserData.name || "";
    document.getElementById("edit-avatar-preview").src = currentUserData.photo || "https://via.placeholder.com/90";
    profileModal.classList.remove("hidden");
});

document.getElementById("close-profile-btn").addEventListener("click", () => {
    profileModal.classList.add("hidden");
});

document.getElementById("change-avatar-btn").addEventListener("click", () => {
    avatarFileInput.click();
});

avatarFileInput.addEventListener("change", (e) => {
    const file = e.target.files[0];
    if (file) {
        selectedAvatarFile = file;
        const reader = new FileReader();
        reader.onload = (ev) => {
            document.getElementById("edit-avatar-preview").src = ev.target.result;
        };
        reader.readAsDataURL(file);
    }
});

// تحويل الصورة إلى DataURL مضغوط كخيار بديل مضمون إذا كان Firebase Storage غير مفعل
function compressImageToBase64(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.readAsDataURL(file);
        reader.onload = (event) => {
            const img = new Image();
            img.src = event.target.result;
            img.onload = () => {
                const canvas = document.createElement("canvas");
                const maxSize = 200;
                let w = img.width;
                let h = img.height;
                if (w > h) {
                    if (w > maxSize) { h *= maxSize / w; w = maxSize; }
                } else {
                    if (h > maxSize) { w *= maxSize / h; h = maxSize; }
                }
                canvas.width = w;
                canvas.height = h;
                const ctx = canvas.getContext("2d");
                ctx.drawImage(img, 0, 0, w, h);
                resolve(canvas.toDataURL("image/jpeg", 0.8));
            };
            img.onerror = reject;
        };
        reader.onerror = reject;
    });
}

document.getElementById("save-profile-btn").addEventListener("click", async () => {
    if (!currentUser) return;
    const newName = document.getElementById("edit-name-input").value.trim();
    const saveBtn = document.getElementById("save-profile-btn");
    saveBtn.disabled = true;
    saveBtn.textContent = "جاري الحفظ...";

    try {
        const updates = {};
        if (newName) updates.name = newName;

        if (selectedAvatarFile) {
            try {
                // المحاولة الأولى: الرفع إلى Firebase Storage
                const avatarRef = storageRef(storage, `avatars/${currentUser.uid}_${Date.now()}`);
                await uploadBytes(avatarRef, selectedAvatarFile);
                updates.photo = await getDownloadURL(avatarRef);
            } catch (storageErr) {
                // المحاولة الثانية: حفظ الصورة مضغوطة مباشرة في قاعدة البيانات لكي تعمل بدون الحاجة لإعداد Storage
                updates.photo = await compressImageToBase64(selectedAvatarFile);
            }
        }

        if (Object.keys(updates).length > 0) {
            await update(ref(db, `users/${currentUser.uid}`), updates);
        }

        selectedAvatarFile = null;
        profileModal.classList.add("hidden");
    } catch (err) {
        alert("حدث خطأ أثناء حفظ التعديلات: " + err.message);
    } finally {
        saveBtn.disabled = false;
        saveBtn.textContent = "حفظ التعديلات";
    }
});

// ==========================================
// لوحة تحكم المطور الرسمي (Admin Panel)
// ==========================================
const adminModal = document.getElementById("admin-modal");

document.getElementById("admin-open-btn").addEventListener("click", () => {
    if (officialAdminUid && currentUser && currentUser.uid !== officialAdminUid) {
        return; // ممنوع لغير المطور الرسمي
    }
    adminModal.classList.remove("hidden");
});

document.getElementById("close-admin-btn").addEventListener("click", () => {
    adminModal.classList.add("hidden");
});

document.getElementById("admin-verify-btn").addEventListener("click", async () => {
    const pass = document.getElementById("admin-pass-input").value;
    if (pass === "zenfar135792468") {
        if (!currentUser) return;
        // حفظ هذا الحساب كالمطور الرسمي في قاعدة البيانات
        await set(ref(db, "config/officialAdminUid"), currentUser.uid);
        officialAdminUid = currentUser.uid;
        isAdminVerified = true;
        updateAdminVisibility();
    } else {
        alert("كلمة المرور غير صحيحة!");
    }
});

// مسح المحادثة الحالية بالكامل (للمطور الرسمي فقط)
document.getElementById("clear-chat-btn").addEventListener("click", () => {
    if (!isAdminVerified) return;
    if (confirm("هل أنت متأكد من مسح جميع الرسائل في هذه المحادثة نهائياً؟")) {
        remove(ref(db, `messages/${currentChatId}`));
    }
});
