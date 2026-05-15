const { app, BrowserWindow, ipcMain, dialog } = require("electron");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");
const chokidar = require("chokidar");
const axios = require("axios");
const FormData = require("form-data");

// firebase imports
const { initializeApp } = require("firebase/app");
const {
  getAuth,
  signInWithEmailAndPassword,
  onAuthStateChanged,
} = require("firebase/auth");
const {
  getFirestore,
  collection,
  addDoc,
  updateDoc,
  doc,
  serverTimestamp,
  query,
  where,
  orderBy,
  getDocs,
} = require("firebase/firestore");

require("dotenv").config();

// Local session storage path
const configPath = path.join(app.getPath("userData"), "session.json");

const firebaseConfig = {
  apiKey: process.env.FIREBASE_API_KEY,
  authDomain: process.env.FIREBASE_AUTH_DOMAIN,
  projectId: process.env.FIREBASE_PROJECT_ID,
  storageBucket: process.env.FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.FIREBASE_APP_ID,
};

const firebaseApp = initializeApp(firebaseConfig);
const db = getFirestore(firebaseApp);
const auth = getAuth(firebaseApp);

const CLOUDINARY_URL = "https://api.cloudinary.com/v1_1/degknry4q/raw/upload";
const UPLOAD_PRESET = "soundsync_preset";

let mainWindow;
let watcher;
let watchedFolder = null;
let selectedProjectId = null;
let currentUser = null;
let debounceTimer = null;

onAuthStateChanged(auth, (user) => {
  if (user) {
    currentUser = user;
    console.log("Electron Auth State: User logged in", user.uid);

    resumeLastWatcher();
  } else {
    currentUser = null;
  }
});

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 850,
    height: 650,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      nodeIntegration: false,
      contextIsolation: true,
    },
  });
  mainWindow.loadFile("index.html");
}

// auto resume logic
async function resumeLastWatcher() {
  if (!fs.existsSync(configPath) || !currentUser) return;

  try {
    const data = JSON.parse(fs.readFileSync(configPath));
    const lastId = data.lastActiveProjectId;
    const lastPath = data.lastPath;
    const lastName = data.lastName;

    if (lastId && lastPath && fs.existsSync(lastPath)) {
      console.log(`Auto-resuming: ${lastPath}`);

      selectedProjectId = lastId;
      watchedFolder = lastPath;

      startChokidar(lastPath);

      setTimeout(() => {
        if (mainWindow) {
          mainWindow.webContents.send("auto-resume-ui", {
            projectId: lastId,
            path: lastPath,
            name: lastName,
          });
        }
      }, 2000);
    }
  } catch (e) {
    console.error("Failed to resume session", e);
  }
}

function startChokidar(folder) {
  if (watcher) watcher.close();
  watcher = chokidar.watch(folder, {
    ignored: /(^|[\/\\])\../,
    persistent: true,
    ignoreInitial: true,
  });

  watcher.on("all", () => {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(createSnapshot, 5000);
  });
}

// --- HELPERS ---
function getFileHash(filePath) {
  const fileBuffer = fs.readFileSync(filePath);
  return crypto.createHash("sha256").update(fileBuffer).digest("hex");
}

function getAllFiles(dirPath, arrayOfFiles = []) {
  const files = fs.readdirSync(dirPath);
  files.forEach((file) => {
    const fullPath = path.join(dirPath, file);
    if (fs.statSync(fullPath).isDirectory()) {
      if (!file.startsWith("."))
        arrayOfFiles = getAllFiles(fullPath, arrayOfFiles);
    } else {
      arrayOfFiles.push(fullPath);
    }
  });
  return arrayOfFiles;
}

async function findExistingFile(hash) {
  const q = query(collection(db, "file_registry"), where("hash", "==", hash));
  const snap = await getDocs(q);
  return !snap.empty ? snap.docs[0].data().url : null;
}

async function uploadToCloudinary(filePath) {
  const formData = new FormData();
  formData.append("file", fs.createReadStream(filePath));
  formData.append("upload_preset", UPLOAD_PRESET);
  formData.append("resource_type", "raw");
  if (selectedProjectId)
    formData.append("folder", `SoundSync/${selectedProjectId}`);

  const response = await axios.post(CLOUDINARY_URL, formData, {
    headers: formData.getHeaders(),
  });
  return response.data.secure_url;
}

async function createSnapshot() {
  if (!watchedFolder || !selectedProjectId || !currentUser) return;
  mainWindow.webContents.send("snapshot-started");

  try {
    const allFilePaths = getAllFiles(watchedFolder);
    const manifest = [];

    for (const filePath of allFilePaths) {
      const relativePath = path.relative(watchedFolder, filePath);
      const hash = getFileHash(filePath);
      let url = await findExistingFile(hash);

      if (!url) {
        url = await uploadToCloudinary(filePath);
        await addDoc(collection(db, "file_registry"), {
          hash,
          url,
          createdAt: serverTimestamp(),
        });
      }

      manifest.push({
        path: relativePath,
        url,
        hash,
        size: fs.statSync(filePath).size,
      });
    }

    const versionRef = await addDoc(
      collection(db, "projects", selectedProjectId, "versions"),
      {
        message: `Auto-sync: ${new Date().toLocaleTimeString()}`,
        manifest,
        createdAt: serverTimestamp(),
        createdBy: currentUser.uid,
        source: "auto",
      },
    );

    await updateDoc(doc(db, "projects", selectedProjectId), {
      latestVersionId: versionRef.id,
    });
    mainWindow.webContents.send("snapshot-complete");
  } catch (err) {
    mainWindow.webContents.send("snapshot-error", { error: err.message });
  }
}

// --- IPC HANDLERS ---
ipcMain.handle("login", async (event, credentials) => {
  try {
    const userCredential = await signInWithEmailAndPassword(
      auth,
      credentials.email,
      credentials.password,
    );
    currentUser = userCredential.user;
    return {
      success: true,
      user: { uid: currentUser.uid, email: currentUser.email },
    };
  } catch (error) {
    return { success: false, error: error.message };
  }
});

ipcMain.handle("get-projects", async () => {
  if (!currentUser) return { success: false, error: "Not authenticated" };
  const q = query(
    collection(db, "projects"),
    where("owner", "==", currentUser.uid),
  );
  const snap = await getDocs(q);
  return {
    success: true,
    projects: snap.docs.map((d) => ({ id: d.id, ...d.data() })),
  };
});

ipcMain.handle("get-versions", async (e, projectId) => {
  const vQuery = query(
    collection(db, "projects", projectId, "versions"),
    orderBy("createdAt", "desc"),
  );
  const snap = await getDocs(vQuery);
  return {
    success: true,
    versions: snap.docs.map((d) => ({ id: d.id, ...d.data() })),
  };
});

ipcMain.handle(
  "start-watching",
  async (event, { projectId, folderPath, projectName }) => {
    selectedProjectId = projectId;
    watchedFolder = folderPath;

    // Save to local session
    fs.writeFileSync(
      configPath,
      JSON.stringify({
        lastActiveProjectId: projectId,
        lastPath: folderPath,
        lastName: projectName,
      }),
    );

    startChokidar(folderPath);
    createSnapshot();
    return { success: true };
  },
);

ipcMain.handle("stop-watching", async () => {
  if (watcher) await watcher.close();
  if (fs.existsSync(configPath)) fs.unlinkSync(configPath);
  return { success: true };
});

ipcMain.handle("select-folder", async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ["openDirectory"],
  });
  return result.canceled ? null : result.filePaths[0];
});

ipcMain.handle(
  "create-new-project",
  async (event, { projectName, folderPath }) => {
    try {
      const docRef = await addDoc(collection(db, "projects"), {
        name: projectName,
        localPath: folderPath,
        createdAt: serverTimestamp(),
        owner: currentUser.uid,
        status: "active",
      });
      return { success: true, projectId: docRef.id };
    } catch (error) {
      return { success: false, error: error.message };
    }
  },
);

ipcMain.handle(
  "download-version",
  async (event, { manifest, downloadPath }) => {
    try {
      for (const file of manifest) {
        const fullPath = path.join(downloadPath, file.path);
        const dir = path.dirname(fullPath);
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        const response = await axios({
          method: "GET",
          url: file.url,
          responseType: "stream",
        });
        const writer = fs.createWriteStream(fullPath);
        response.data.pipe(writer);
        await new Promise((res, rej) => {
          writer.on("finish", res);
          writer.on("error", rej);
        });
      }
      return { success: true };
    } catch (error) {
      return { success: false, error: error.message };
    }
  },
);

app.whenReady().then(createWindow);
