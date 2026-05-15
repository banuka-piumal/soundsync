const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("electronAPI", {
  login: (data) => ipcRenderer.invoke("login", data),
  getProjects: () => ipcRenderer.invoke("get-projects"),
  getVersions: (projectId) => ipcRenderer.invoke("get-versions", projectId),
  createProject: (data) => ipcRenderer.invoke("create-new-project", data),
  selectFolder: () => ipcRenderer.invoke("select-folder"),
  startWatching: (data) => ipcRenderer.invoke("start-watching", data),
  stopWatching: () => ipcRenderer.invoke("stop-watching"),
  downloadVersion: (data) => ipcRenderer.invoke("download-version", data),

  onSnapshotStarted: (cb) => ipcRenderer.on("snapshot-started", () => cb()),
  onSnapshotComplete: (cb) => ipcRenderer.on("snapshot-complete", () => cb()),
  onSnapshotError: (cb) => ipcRenderer.on("snapshot-error", (_, d) => cb(d)),

  onAutoResume: (cb) => ipcRenderer.on("auto-resume-ui", (_, d) => cb(d)),
});
