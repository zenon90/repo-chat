import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult, onAuthStateChanged, signOut, setPersistence, browserLocalPersistence } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getDatabase, ref, set, push, onValue, update, remove, get } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

const firebaseConfig = {
  apiKey: "AIzaSyA5A1Rmft-3Mv_eQOA6yRxJLUum9NzeF1E",
  authDomain: "zeus-chat-90.firebaseapp.com",
  databaseURL: "https://zeus-chat-90-default-rtdb.firebaseio.com",
  projectId: "zeus-chat-90",
  storageBucket: "zeus-chat-90.firebasestorage.app",
  messagingSenderId: "83531740657",
  appId: "1:83531740657:web:52380a1e0413b801b04050",
  measurementId: "G-SCQK5VZRB2"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);
const provider = new GoogleAuthProvider();

// حفظ تسجيل الدخول الدائم في المتصفح
setPersistence(auth, browserLocalPersistence).catch(() => {});

let currentUser = null;
let currentUserData = null;
let currentChatId = "global_group";
let isAdminVerified = false;
let soundEnabled = true;
let isInitialLoad = true;
let unsubscribeMessages = null;
let allUsersCache = [];

// متغيرات الميزات الجديدة
let isViewOnceMode = false;
let replyTarget = null;
let forwardMessageData = null;

const authScreen = document.getElementById("auth-screen");
const appScreen = document.getElementById("app-screen");
const bannedScreen = document.getElementById("banned-screen");
const errorBox = document.getElementById("auth-error-box");
const messagesContainer = document.getElementById("messages-container");
const messageInput = document.getElementById("message-input");
const adminOpenBtn = document.getElementById("admin-open-btn");
const sidebar = document.getElementById("sidebar");
const sidebarOverlay = document.getElementById("sidebar-overlay");

function playNotificationSound() {
    if (!soundEnabled) return;
    try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(600, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(900, ctx.currentTime + 0.12);
        gain.gain.setValueAtTime(0.08, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.25);
    } catch (e) {}
}

// التحكم في القائمة الجانبية
function toggleSidebar(forceClose = false) {
    if (forceClose) {
        sidebar.classList.remove("open");
        sidebarOverlay.classList.add("hidden");
    } else {
        sidebar.classList.toggle("open");
        sidebarOverlay.classList.toggle("hidden");
    }
}

document.getElementById("toggle-sidebar-btn").addEventListener("click", () => toggleSidebar(false));
document.getElementById("close-sidebar-btn").addEventListener("click", () => toggleSidebar(true));
sidebarOverlay.addEventListener("click", () => toggleSidebar(true));

// تسجيل الدخول
getRedirectResult(auth).catch((err) => showAuthError(err));

document.getElementById("google-login-btn").addEventListener("click", async () => {
    errorBox.classList.add("hidden");
    try {
        await setPersistence(auth, browserLocalPersistence);
        await signInWithPopup(auth, provider);
    } catch (err) {
        if (err.code === "auth/popup-blocked" || err.code === "auth/cancelled-popup-request") {
            signInWithRedirect(auth, provider).catch(e => showAuthError(e));
        } else {
            showAuthError(err);
        }
    }
});

function showAuthError(err) {
    errorBox.classList.remove("hidden");
    errorBox.innerHTML = `<strong>تعذر تسجيل الدخول:</strong> ${err.message}`;
}

const doLogout = () => signOut(auth);
document.getElementById("logout-btn").addEventListener("click", doLogout);
document.getElementById("banned-logout-btn").addEventListener("click", doLogout);

// مراقبة حالة المستخدم
onAuthStateChanged(auth, async (user) => {
    if (user) {
        currentUser = user;
        const userRef = ref(db, `users/${user.uid}`);
        const snapshot = await get(userRef);

        if (!snapshot.exists()) {
            await set(userRef, {
                uid: user.uid,
                name: user.displayName || "عضو Zeus",
                email: user.email || "",
                photo: user.photoURL || "https://via.placeholder.com/45",
                banned: false,
                joinedGroup: true
            });
        }

        onValue(ref(db, "settings/officialDeveloperUid"), (devSnap) => {
            const devUid = devSnap.val();
            if (!devUid || devUid === user.uid) {
                adminOpenBtn.classList.remove("hidden");
                if (devUid === user.uid) {
                    isAdminVerified = true;
                    document.getElementById("admin-login-section").classList.add("hidden");
                    document.getElementById("admin-dashboard-section").classList.remove("hidden");
                }
            } else {
                adminOpenBtn.classList.add("hidden");
                isAdminVerified = false;
            }
        });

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
                document.getElementById("my-avatar").src = data.photo || "https://via.placeholder.com/45";
                document.getElementById("my-name").textContent = data.name;
            }
        });

        loadUsersList();
        // فتح الجروب العام مباشرة عند الدخول
        switchChat("global_group", "الجروب العام (Repo Group)", "يضم جميع أعضاء مشروع Zeus");
    } else {
        currentUser = null;
        currentUserData = null;
        isAdminVerified = false;
        appScreen.classList.add("hidden");
        bannedScreen.classList.add("hidden");
        authScreen.classList.remove("hidden");
    }
});

// تحميل قائمة المحادثات الخاصة والأعضاء
function loadUsersList() {
    onValue(ref(db, "users"), (snapshot) => {
        const usersContainer = document.getElementById("users-container");
        const adminUsersContainer = document.getElementById("admin-users-container");
        usersContainer.innerHTML = "";
        adminUsersContainer.innerHTML = "";
        allUsersCache = [];

        let totalCount = 0;
        let activePeers = 0;

        snapshot.forEach((child) => {
            const u = child.val();
            totalCount++;

            if (u.uid !== currentUser.uid && !u.banned) {
                activePeers++;
                allUsersCache.push(u);

                const privateId = [currentUser.uid, u.uid].sort().join("_");
                const card = document.createElement("div");
                card.className = `chat-card ${currentChatId === privateId ? "active" : ""}`;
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
                    switchChat(privateId, u.name, "محادثة خاصة");
                    toggleSidebar(true);
                });
                usersContainer.appendChild(card);
            }

            const adminRow = document.createElement("div");
            adminRow.className = "admin-user-row";
            adminRow.innerHTML = `
                <div>
                    <strong>${u.name}</strong><br>
                    <small style="color:#b892ff">${u.email}</small>
                </div>
                <div>
                    <button type="button" class="${u.banned ? 'unban-btn' : 'ban-btn'} toggle-ban-btn">
                        ${u.banned ? 'رفع الحظر' : 'حظر'}
                    </button>
                    <button type="button" class="del-btn del-user-btn">حذف</button>
                </div>
            `;
            adminRow.querySelector(".toggle-ban-btn").addEventListener("click", () => {
                update(ref(db, `users/${u.uid}`), { banned: !u.banned });
            });
            adminRow.querySelector(".del-user-btn").addEventListener("click", () => {
                if (confirm(`هل تريد حذف حساب ${u.name} نهائياً؟`)) {
                    remove(ref(db, `users/${u.uid}`));
                }
            });
            adminUsersContainer.appendChild(adminRow);
        });

        document.getElementById("total-users-count").textContent = totalCount;
        document.getElementById("online-users-count").textContent = activePeers;
    });
}

document.getElementById("btn-global-chat").addEventListener("click", (e) => {
    document.querySelectorAll(".chat-card").forEach(c => c.classList.remove("active"));
    e.currentTarget.classList.add("active");
    switchChat("global_group", "الجروب العام (Repo Group)", "يضم جميع أعضاء مشروع Zeus");
    toggleSidebar(true);
});

function switchChat(chatId, title, desc) {
    currentChatId = chatId;
    isInitialLoad = true;
    clearReply();
    document.getElementById("current-chat-name").textContent = title;
    document.getElementById("current-chat-desc").textContent = desc;
    messagesContainer.innerHTML = "";

    if (unsubscribeMessages) unsubscribeMessages();

    const msgsRef = ref(db, `messages/${chatId}`);
    unsubscribeMessages = onValue(msgsRef, (snapshot) => {
        if (currentChatId !== chatId) return;
        messagesContainer.innerHTML = "";
        let lastMsg = null;

        snapshot.forEach((child) => {
            const msgData = child.val();
            renderMessage(child.key, msgData);
            lastMsg = msgData;
        });

        if (!isInitialLoad && lastMsg && lastMsg.senderId !== currentUser.uid) {
            playNotificationSound();
        }
        isInitialLoad = false;
        messagesContainer.scrollTop = messagesContainer.scrollHeight;
    });
}

// عرض الرسالة بكل خصائصها
function renderMessage(msgKey, msg) {
    const isMine = msg.senderId === currentUser.uid;
    const canDelete = isMine || isAdminVerified;
    const div = document.createElement("div");
    div.className = `message-card ${isMine ? "mine" : ""}`;

    // شارة إعادة التوجيه
    let forwardedHTML = msg.forwarded ? `<div class="forwarded-badge"><i class="fas fa-share"></i> رسالة مُعاد توجيهها</div>` : "";

    // اقتباس الرد
    let replyHTML = "";
    if (msg.replyTo) {
        replyHTML = `
            <div class="quoted-reply">
                <strong>${msg.replyTo.senderName}</strong>
                <span>${msg.replyTo.previewText}</span>
            </div>
        `;
    }

    // محتوى الرسالة
    let contentHTML = "";
    if (msg.type === "text") {
        contentHTML = `<p>${escapeHTML(msg.text)}</p>`;
    } else if (msg.viewOnce) {
        const openedBy = msg.openedBy || {};
        const hasOpened = openedBy[currentUser.uid] === true;
        const labelMap = { image: "صورة للعرض مرة واحدة", video: "فيديو للعرض مرة واحدة", audio: "تسجيل صوتي للاستماع مرة واحدة" };
        const iconMap = { image: "fa-image", video: "fa-video", audio: "fa-microphone" };

        if (isMine) {
            contentHTML = `<div class="view-once-btn opened"><i class="fas ${iconMap[msg.type]}"></i> أرسلت ${labelMap[msg.type]}</div>`;
        } else if (hasOpened) {
            contentHTML = `<div class="view-once-btn opened"><i class="fas fa-check-circle"></i> تم الفتح</div>`;
        } else {
            contentHTML = `<button type="button" class="view-once-btn open-once-action"><i class="fas ${iconMap[msg.type]}"></i> اضغط لفتح (${labelMap[msg.type]})</button>`;
        }
    } else {
        if (msg.type === "image") {
            contentHTML = `
                <div class="media-wrapper">
                    <img src="${msg.mediaUrl}" alt="صورة" class="preview-media-trigger">
                    <a href="${msg.mediaUrl}" download="repo_image_${Date.now()}.jpg" class="save-media-link"><i class="fas fa-download"></i> حفظ الصورة</a>
                </div>`;
        } else if (msg.type === "video") {
            contentHTML = `
                <div class="media-wrapper">
                    <video src="${msg.mediaUrl}" controls></video>
                    <a href="${msg.mediaUrl}" download="repo_video_${Date.now()}.mp4" class="save-media-link"><i class="fas fa-download"></i> حفظ الفيديو</a>
                </div>`;
        } else if (msg.type === "audio") {
            contentHTML = `
                <div class="media-wrapper">
                    <audio src="${msg.mediaUrl}" controls></audio>
                    <a href="${msg.mediaUrl}" download="repo_audio_${Date.now()}.webm" class="save-media-link"><i class="fas fa-download"></i> حفظ الصوت</a>
                </div>`;
        }
    }

    div.innerHTML = `
        <div class="msg-header">
            <span class="msg-sender">${isMine ? "أنت" : escapeHTML(msg.senderName)}</span>
            <div class="msg-actions">
                <button type="button" class="msg-action-btn reply-btn" title="رد"><i class="fas fa-reply"></i></button>
                ${!msg.viewOnce ? `<button type="button" class="msg-action-btn forward-btn" title="إعادة توجيه"><i class="fas fa-share"></i></button>` : ""}
                ${canDelete ? `<button type="button" class="msg-action-btn del delete-msg-btn" title="حذف"><i class="fas fa-trash"></i></button>` : ""}
            </div>
        </div>
        ${forwardedHTML}
        ${replyHTML}
        ${contentHTML}
    `;

    // حدث الرد
    div.querySelector(".reply-btn").addEventListener("click", () => {
        const preview = msg.type === "text" ? msg.text : `[وسائط: ${msg.type}]`;
        setReply(msg.senderName, preview);
    });

    // حدث إعادة التوجيه
    const fwdBtn = div.querySelector(".forward-btn");
    if (fwdBtn) {
        fwdBtn.addEventListener("click", () => openForwardModal(msg));
    }

    // حدث الحذف
    const delBtn = div.querySelector(".delete-msg-btn");
    if (delBtn) {
        delBtn.addEventListener("click", () => remove(ref(db, `messages/${currentChatId}/${msgKey}`)));
    }

    // فتح الوسائط العادية في العارض
    const imgTrigger = div.querySelector(".preview-media-trigger");
    if (imgTrigger) {
        imgTrigger.addEventListener("click", () => openMediaViewer(msg.type, msg.mediaUrl, false));
    }

    // فتح الوسائط لمرة واحدة
    const onceBtn = div.querySelector(".open-once-action");
    if (onceBtn) {
        onceBtn.addEventListener("click", async () => {
            await update(ref(db, `messages/${currentChatId}/${msgKey}/openedBy`), {
                [currentUser.uid]: true
            });
            openMediaViewer(msg.type, msg.mediaUrl, true);
        });
    }

    messagesContainer.appendChild(div);
}

// عارض الوسائط (مع دعم الحفظ أو الحماية لمرة واحدة)
const viewerModal = document.getElementById("media-viewer-modal");
const viewerBody = document.getElementById("viewer-body");
const viewerDownloadBtn = document.getElementById("viewer-download-btn");

function openMediaViewer(type, url, isOnce) {
    viewerBody.innerHTML = "";
    document.getElementById("viewer-title").textContent = isOnce ? "عرض لمرة واحدة (سيختفي عند الإغلاق)" : "معاينة وحفظ الوسائط";

    if (isOnce) {
        viewerDownloadBtn.classList.add("hidden");
    } else {
        viewerDownloadBtn.classList.remove("hidden");
        viewerDownloadBtn.href = url;
        viewerDownloadBtn.download = `RepoChat_${Date.now()}.${type === 'image' ? 'jpg' : type === 'video' ? 'mp4' : 'webm'}`;
    }

    if (type === "image") {
        viewerBody.innerHTML = `<img src="${url}" alt="صورة">`;
    } else if (type === "video") {
        viewerBody.innerHTML = `<video src="${url}" controls autoplay></video>`;
    } else if (type === "audio") {
        viewerBody.innerHTML = `<audio src="${url}" controls autoplay></audio>`;
    }

    viewerModal.classList.remove("hidden");
}

document.getElementById("close-viewer-btn").addEventListener("click", () => {
    viewerBody.innerHTML = "";
    viewerModal.classList.add("hidden");
});

// نظام الرد على الرسالة
const replyBar = document.getElementById("reply-preview-bar");
function setReply(senderName, previewText) {
    replyTarget = { senderName, previewText };
    document.getElementById("reply-preview-sender").textContent = `الرد على ${senderName}`;
    document.getElementById("reply-preview-text").textContent = previewText;
    replyBar.classList.remove("hidden");
    messageInput.focus();
}

function clearReply() {
    replyTarget = null;
    replyBar.classList.add("hidden");
}
document.getElementById("cancel-reply-btn").addEventListener("click", clearReply);

// نظام إعادة التوجيه
const forwardModal = document.getElementById("forward-modal");
const forwardTargetsList = document.getElementById("forward-targets-list");

function openForwardModal(msg) {
    forwardMessageData = msg;
    forwardTargetsList.innerHTML = "";

    // خيار الجروب العام
    const groupItem = document.createElement("div");
    groupItem.className = "chat-card";
    groupItem.innerHTML = `<div class="chat-icon"><i class="fas fa-users"></i></div><div class="chat-info"><h4>الجروب العام (Repo Group)</h4></div>`;
    groupItem.addEventListener("click", () => executeForward("global_group"));
    forwardTargetsList.appendChild(groupItem);

    // خيارات المستخدمين
    allUsersCache.forEach(u => {
        const privateId = [currentUser.uid, u.uid].sort().join("_");
        const item = document.createElement("div");
        item.className = "chat-card";
        item.innerHTML = `<img src="${u.photo || 'https://via.placeholder.com/40'}"><div class="chat-info"><h4>${u.name}</h4></div>`;
        item.addEventListener("click", () => executeForward(privateId));
        forwardTargetsList.appendChild(item);
    });

    forwardModal.classList.remove("hidden");
}

async function executeForward(targetChatId) {
    if (!forwardMessageData) return;
    const payload = {
        senderId: currentUser.uid,
        senderName: currentUserData ? currentUserData.name : currentUser.displayName,
        type: forwardMessageData.type,
        forwarded: true,
        timestamp: Date.now()
    };
    if (forwardMessageData.text) payload.text = forwardMessageData.text;
    if (forwardMessageData.mediaUrl) payload.mediaUrl = forwardMessageData.mediaUrl;

    await push(ref(db, `messages/${targetChatId}`), payload);
    forwardModal.classList.add("hidden");
    forwardMessageData = null;
}

document.getElementById("close-forward-btn").addEventListener("click", () => {
    forwardModal.classList.add("hidden");
});

// تفعيل / إلغاء وضع الفتح لمرة واحدة
const onceToggleBtn = document.getElementById("once-toggle-btn");
onceToggleBtn.addEventListener("click", () => {
    isViewOnceMode = !isViewOnceMode;
    onceToggleBtn.classList.toggle("active-mode", isViewOnceMode);
    onceToggleBtn.innerHTML = isViewOnceMode ? '<i class="fas fa-eye-slash"></i>' : '<i class="fas fa-eye"></i>';
    alert(isViewOnceMode ? "تم تفعيل وضع (الفتح لمرة واحدة) للصورة أو الفيديو أو التسجيل الصوتي القادم." : "تم إيقاف وضع الفتح لمرة واحدة.");
});

// إرسال رسالة نصية
function sendTextMessage() {
    const text = messageInput.value.trim();
    if (!text) return;

    const payload = {
        senderId: currentUser.uid,
        senderName: currentUserData ? currentUserData.name : currentUser.displayName,
        type: "text",
        text: text,
        timestamp: Date.now()
    };
    if (replyTarget) payload.replyTo = replyTarget;

    push(ref(db, `messages/${currentChatId}`), payload);
    messageInput.value = "";
    clearReply();
}

document.getElementById("send-btn").addEventListener("click", sendTextMessage);
messageInput.addEventListener("keypress", (e) => {
    if (e.key === "Enter") sendTextMessage();
});

// ضغط الصور
function compressImage(file, maxWidth = 800, quality = 0.7) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.readAsDataURL(file);
        reader.onload = (event) => {
            const img = new Image();
            img.src = event.target.result;
            img.onload = () => {
                const canvas = document.createElement("canvas");
                let w = img.width;
                let h = img.height;
                if (w > maxWidth) {
                    h = Math.round((h * maxWidth) / w);
                    w = maxWidth;
                }
                canvas.width = w;
                canvas.height = h;
                const ctx = canvas.getContext("2d");
                ctx.drawImage(img, 0, 0, w, h);
                resolve(canvas.toDataURL("image/jpeg", quality));
            };
            img.onerror = reject;
        };
        reader.onerror = reject;
    });
}

function fileToBase64(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.readAsDataURL(file);
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
    });
}

// إرسال الصور والفيديو والملفات الصوتية مباشرة عبر Realtime Database
const fileInput = document.getElementById("file-input");
document.getElementById("attach-btn").addEventListener("click", () => fileInput.click());

fileInput.addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    let type = "image";
    if (file.type.startsWith("video/")) type = "video";
    else if (file.type.startsWith("audio/")) type = "audio";

    try {
        let mediaUrl = "";
        if (type === "image") {
            mediaUrl = await compressImage(file, 850, 0.75);
        } else {
            if (file.size > 4.5 * 1024 * 1024) {
                alert("حجم الفيديو أو الصوت كبير جداً؛ الحد الأقصى هو 4.5 ميجابايت.");
                fileInput.value = "";
                return;
            }
            mediaUrl = await fileToBase64(file);
        }

        const payload = {
            senderId: currentUser.uid,
            senderName: currentUserData ? currentUserData.name : currentUser.displayName,
            type: type,
            mediaUrl: mediaUrl,
            viewOnce: isViewOnceMode,
            timestamp: Date.now()
        };
        if (replyTarget) payload.replyTo = replyTarget;

        await push(ref(db, `messages/${currentChatId}`), payload);

        if (isViewOnceMode) {
            isViewOnceMode = false;
            onceToggleBtn.classList.remove("active-mode");
            onceToggleBtn.innerHTML = '<i class="fas fa-eye"></i>';
        }
        clearReply();
    } catch (err) {
        alert("تعذر إرسال الملف: " + err.message);
    }
    fileInput.value = "";
});

// تسجيل رسالة صوتية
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
                try {
                    const mediaUrl = await fileToBase64(audioBlob);
                    const payload = {
                        senderId: currentUser.uid,
                        senderName: currentUserData ? currentUserData.name : currentUser.displayName,
                        type: "audio",
                        mediaUrl: mediaUrl,
                        viewOnce: isViewOnceMode,
                        timestamp: Date.now()
                    };
                    if (replyTarget) payload.replyTo = replyTarget;

                    await push(ref(db, `messages/${currentChatId}`), payload);

                    if (isViewOnceMode) {
                        isViewOnceMode = false;
                        onceToggleBtn.classList.remove("active-mode");
                        onceToggleBtn.innerHTML = '<i class="fas fa-eye"></i>';
                    }
                    clearReply();
                } catch (err) {
                    alert("فشل إرسال التسجيل الصوتي.");
                }
                stream.getTracks().forEach(track => track.stop());
            };
            mediaRecorder.start();
            recordBtn.classList.add("recording");
        } catch (err) {
            alert("يرجى السماح بالوصول للميكروفون.");
        }
    } else {
        mediaRecorder.stop();
        recordBtn.classList.remove("recording");
    }
});

// الصوت
const soundToggleBtn = document.getElementById("sound-toggle-btn");
soundToggleBtn.addEventListener("click", () => {
    soundEnabled = !soundEnabled;
    soundToggleBtn.innerHTML = soundEnabled ? '<i class="fas fa-volume-up"></i>' : '<i class="fas fa-volume-mute"></i>';
});

// تعديل الملف الشخصي
const profileModal = document.getElementById("profile-modal");
const avatarFileInput = document.getElementById("avatar-file-input");
let selectedAvatarBase64 = null;

document.getElementById("profile-open-btn").addEventListener("click", () => {
    selectedAvatarBase64 = null;
    document.getElementById("edit-name-input").value = currentUserData ? currentUserData.name : "";
    document.getElementById("edit-avatar-preview").src = currentUserData ? currentUserData.photo : "";
    profileModal.classList.remove("hidden");
});

document.getElementById("close-profile-btn").addEventListener("click", () => profileModal.classList.add("hidden"));
document.getElementById("change-avatar-btn").addEventListener("click", () => avatarFileInput.click());

avatarFileInput.addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (file) {
        selectedAvatarBase64 = await compressImage(file, 250, 0.75);
        document.getElementById("edit-avatar-preview").src = selectedAvatarBase64;
    }
});

document.getElementById("save-profile-btn").addEventListener("click", async () => {
    const newName = document.getElementById("edit-name-input").value.trim();
    if (!newName) return alert("يرجى كتابة الاسم.");

    const updates = { name: newName };
    if (selectedAvatarBase64) updates.photo = selectedAvatarBase64;

    await update(ref(db, `users/${currentUser.uid}`), updates);
    profileModal.classList.add("hidden");
});

// لوحة تحكم المطور
const adminModal = document.getElementById("admin-modal");
adminOpenBtn.addEventListener("click", () => adminModal.classList.remove("hidden"));
document.getElementById("close-admin-btn").addEventListener("click", () => adminModal.classList.add("hidden"));

document.getElementById("admin-verify-btn").addEventListener("click", async () => {
    const pass = document.getElementById("admin-pass-input").value;
    if (pass === "zenfar135792468") {
        await set(ref(db, "settings/officialDeveloperUid"), currentUser.uid);
        isAdminVerified = true;
        document.getElementById("admin-login-section").classList.add("hidden");
        document.getElementById("admin-dashboard-section").classList.remove("hidden");
        switchChat(currentChatId, document.getElementById("current-chat-name").textContent, document.getElementById("current-chat-desc").textContent);
    } else {
        alert("كلمة المرور غير صحيحة!");
    }
});

document.getElementById("clear-chat-btn").addEventListener("click", () => {
    if (confirm("هل أنت متأكد من مسح جميع الرسائل في هذه المحادثة؟")) {
        remove(ref(db, `messages/${currentChatId}`));
    }
});

function escapeHTML(str) {
    if (!str) return "";
    return str.replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}
