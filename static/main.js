const socket = io();
const fileList = document.getElementById('fileList');
const deleteAllBtn = document.getElementById('deleteAllBtn');
const uploadForm = document.getElementById('uploadForm');
const fileInput = document.getElementById('fileInput');
const dropzone = document.getElementById('dropzone');
const stagingArea = document.getElementById('stagingArea');
const uploadBtn = document.getElementById('uploadBtn');

let filesToUpload = [];

/* ---------- پاپ‌آپ تایید سفارشی ---------- */
function showConfirm(message, callback) {
    const overlay = document.getElementById("confirmOverlay");
    const msg = document.getElementById("confirmMessage");
    const okBtn = document.getElementById("confirmOk");
    const cancelBtn = document.getElementById("confirmCancel");

    msg.innerText = message;
    overlay.style.display = "flex";

    const close = () => overlay.style.display = "none";

    cancelBtn.onclick = () => {
        close();
        callback(false);
    };

    okBtn.onclick = () => {
        close();
        callback(true);
    };
}

/* ---------- Drag & Drop ---------- */
['dragenter','dragover','dragleave','drop'].forEach(ev=>{
    dropzone.addEventListener(ev, (e)=>{
        e.preventDefault();
        e.stopPropagation();
    });
});

['dragenter','dragover'].forEach(ev=>{
    dropzone.addEventListener(ev, ()=> dropzone.classList.add('dragover'));
});

['dragleave','drop'].forEach(ev=>{
    dropzone.addEventListener(ev, ()=> dropzone.classList.remove('dragover'));
});

dropzone.addEventListener('drop', (e)=>{
    handleSelectedFiles(e.dataTransfer.files);
});
fileInput.addEventListener('change',(e)=>{
    handleSelectedFiles(e.target.files);
    fileInput.value='';
});

/* ---------- مدیریت فایل‌های انتخاب شده ---------- */
function handleSelectedFiles(files) {
    Array.from(files).forEach(file=>{
        if (!filesToUpload.some(f=>f.name===file.name && f.size===file.size)) {
            filesToUpload.push(file);
        }
    });
    updateStagingUI();
}

function removeStagedFile(index) {
    filesToUpload.splice(index, 1);
    updateStagingUI();
}

function updateStagingUI() {
    stagingArea.innerHTML = "";

    if (filesToUpload.length > 0) {
        dropzone.classList.add('shrunk');
        stagingArea.style.display = 'block';
        uploadBtn.style.display = 'inline-flex';

        filesToUpload.forEach((file, index)=>{
            let size = (file.size / 1024).toFixed(2);
            let unit = "KB";

            if (size > 1024) {
                size = (size / 1024).toFixed(2);
                unit = "MB";
            }

            stagingArea.innerHTML += `
            <div class="staged-item">
                <div class="staged-info">
                    <i class="fas fa-file-alt" style="color:#38bdf8;margin-left:5px;"></i>
                    <span>${file.name}</span>
                    <span class="staged-size">(${size} ${unit})</span>
                </div>

                <button class="btn-cancel-staged" onclick="removeStagedFile(${index})">
                    <i class="fas fa-times-circle"></i>
                </button>
            </div>`;
        });

    } else {
        dropzone.classList.remove('shrunk');
        stagingArea.style.display = 'none';
        uploadBtn.style.display = 'none';
    }
}

/* ---------- آپلود با XHR + پروگرس‌بار تک‌تک (ترافیک فضایی) ---------- */
uploadForm.onsubmit = async (e) => {
  e.preventDefault();

  if (filesToUpload.length === 0) {
      alert("اول یه چیزی بنداز تو سیاهچاله رفیق! 🚀");
      return;
  }

  // دکمه آپلود رو مخفی می‌کنیم که وسط کار کسی دو بار کلیک نکنه
  uploadBtn.style.display = 'none';

  // فایل‌ها رو دونه دونه می‌فرستیم تو مدار
  // یه کپی می‌گیریم که طول آرایه در حین حذف شدن به هم نریزه
  const filesToProcess = [...filesToUpload];

  for (let i = 0; i < filesToProcess.length; i++) {
      let file = filesToProcess[i];
      await uploadSingleRocket(file);
  }

  // وقتی همه پروازها تموم شد
  uploadBtn.style.display = 'inline-flex';
};

function uploadSingleRocket(file) {
  return new Promise((resolve) => {
      const formData = new FormData();
      formData.append("file", file); // تک‌فایل می‌فرستیم

      const xhr = new XMLHttpRequest();
      xhr.open("POST", "/upload");

      // ساخت پروگرس‌بار برای همین فایل
      const box = document.createElement("div");
      box.className = "upload-progress-box";
      box.innerHTML = `
          <div class="up-title">آپلود: ${file.name.substring(0, 15)}...</div>
          <div class="up-bar"><div class="up-fill"></div></div>
          <div class="up-speed">سرعت: 0 MB/s</div>
      `;
      document.body.appendChild(box);

      const fill = box.querySelector(".up-fill");
      const speedTxt = box.querySelector(".up-speed");

      let lastLoaded = 0;
      let lastTime = Date.now();

      xhr.upload.onprogress = (e) => {
          if (e.lengthComputable) {
              const percent = (e.loaded / e.total) * 100;
              fill.style.width = percent + "%";

              let now = Date.now();
              let difftime = (now - lastTime) / 1000;

              // آپدیت سرعت هر نیم ثانیه (محاسبه مگابایت بر ثانیه)
              if (difftime >= 0.5) {
                  let diffLoaded = e.loaded - lastLoaded;
                  let speed = (diffLoaded / (1024 * 1024) / difftime).toFixed(2);
                  speedTxt.innerHTML = "سرعت: " + speed + " MB/s";
                  lastLoaded = e.loaded;
                  lastTime = now;
              }
          }
      };

      xhr.onload = () => {
          document.body.removeChild(box);
          if (xhr.status === 200) {
              // موفقیت! همین الان از لیست انتظار حذفش کن
              filesToUpload = filesToUpload.filter(f => f.name !== file.name || f.size !== file.size);
              updateStagingUI();
              // چون سوکت تو بک‌اند فعاله، فایل خودکار به لیست پایین هم اضافه میشه! 😎
          } else {
              console.error("سقوط آزاد فایل:", file.name);
          }
          resolve(); // اتمام این فایل، برو سراغ بعدی
      };

      xhr.onerror = () => {
          document.body.removeChild(box);
          console.error("ارتباط راداری قطع شد!");
          resolve();
      };

      xhr.send(formData);
  });
}


/* ---------- نمایش فایل‌ها ---------- */
function displayFiles(files) {
    fileList.innerHTML = "";

    if (files.length === 0) {
        fileList.innerHTML = `<p id="emptyMsg" style="text-align:center;color:#64748b;">سیاهچاله خالیه! فایلی نیست...</p>`;
        return;
    }

    files.forEach(f => addFileToList(f));
}

function addFileToList(file) {
    const emptyMsg = document.getElementById('emptyMsg');
    if(emptyMsg) emptyMsg.remove();

    let size = (file.size / 1024).toFixed(2);
    let unit = "KB";

    if (size > 1024) {
        size = (size / 1024).toFixed(2);
        unit = "MB";
    }

    const row = document.createElement("div");
    row.className = "file-row";
    row.id = "file-" + file.name;

    row.innerHTML = `
        <div class="file-info">
            <i class="fas fa-file-alt fa-2x" style="color:#94a3b8;"></i>
            <div>
                <div class="file-name">${file.name}</div>
                <div class="file-size">${size} ${unit}</div>
            </div>
        </div>

        <div class="action-div">
            <a href="/download/${file.name}" class="btn btn-neon-blue">
                <i class="fas fa-download"></i>
            </a>

            <button class="btn btn-neon-red" onclick="deleteFile('${file.name}')">
                <i class="fas fa-trash"></i>
            </button>
        </div>
    `;
    fileList.appendChild(row);
}

/* ---------- حذف فایل ---------- */
function deleteFile(filename) {
    showConfirm("مطمئنی می‌خوای اینو حذف کنی؟ 😢", (ok)=>{
        if (!ok) return;
        fetch("/delete/" + filename, { method: "DELETE" });
    });
}

deleteAllBtn.onclick = () => {
    showConfirm("داری همه رو پاک می‌کنی؟ 😳💣", (ok)=>{
        if (!ok) return;
        fetch("/delete-all", { method: "DELETE" });
    });
};

/* ---------- سوکت‌ها ---------- */
socket.on("init_files", files => displayFiles(files));

socket.on("new_file", file => addFileToList(file));

socket.on("file_deleted", data => {
    const row = document.getElementById("file-" + data.name);
    if (row) row.remove();
    if (fileList.children.length === 0) displayFiles([]);
});

socket.on("all_files_deleted", () => displayFiles([]));
