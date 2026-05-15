import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import JSZip from "jszip";
import {
  doc,
  getDoc,
  collection,
  addDoc,
  query,
  orderBy,
  onSnapshot,
  serverTimestamp,
  updateDoc,
} from "firebase/firestore";
import { db } from "../firebase";
import { uploadFile } from "../cloudinary";
import { useParams, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import toast, { Toaster } from "react-hot-toast";
import { format } from "date-fns";

export default function ProjectPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [project, setProject] = useState(null);
  const [versions, setVersions] = useState([]);
  const [loadingProject, setLoadingProject] = useState(true);
  const [showUploadForm, setShowUploadForm] = useState(false);

  const { register, handleSubmit, reset } = useForm();

  useEffect(() => {
    async function fetchProject() {
      try {
        const snap = await getDoc(doc(db, "projects", id));
        if (snap.exists()) {
          setProject({ id: snap.id, ...snap.data() });
        } else {
          toast.error("Project not found");
          navigate("/dashboard");
        }
      } catch (err) {
        toast.error("Failed to load project");
        navigate("/dashboard");
      }
      setLoadingProject(false);
    }
    fetchProject();
  }, [id, navigate]);

  useEffect(() => {
    const q = query(
      collection(db, "projects", id, "versions"),
      orderBy("createdAt", "desc"),
    );
    const unsub = onSnapshot(
      q,
      (snapshot) => {
        setVersions(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })));
      },
      (err) => {
        console.error(err);
        toast.error("Failed to load versions");
      },
    );
    return unsub;
  }, [id]);

  /** * NEW DOWNLOAD LOGIC
   * Handles both the old ZIP format and the new Manifest format
   */
  async function handleDownload(version) {
    if (version.manifest && version.manifest.length > 0) {
      const zip = new JSZip();
      const toastId = toast.loading("Bundling project files...");

      try {
        // Download all files in parallel
        const filePromises = version.manifest.map(async (file) => {
          const response = await fetch(file.url);
          const blob = await response.blob();
          // This recreates your original folder structure inside the ZIP
          zip.file(file.path, blob);
        });

        await Promise.all(filePromises);

        // Generate the ZIP file
        const content = await zip.generateAsync({ type: "blob" });

        // Trigger the save
        const link = document.createElement("a");
        link.href = URL.createObjectURL(content);
        link.download = `${project?.name}_${version.message || "version"}.zip`;
        link.click();

        toast.success("Project downloaded!", { id: toastId });
      } catch (error) {
        console.error(error);
        toast.error("Download failed.", { id: toastId });
      }
    } else {
      async function handleDownload(version) {
        // If it's a new "Git-style" version with a manifest
        if (version.manifest && version.manifest.length > 0) {
          toast.success(`Downloading ${version.manifest.length} files...`);

          // We use a small delay between downloads to prevent the browser from crashing
          version.manifest.forEach((file, index) => {
            setTimeout(() => {
              const link = document.createElement("a");
              link.href = file.url;
              // Extracts the filename from the path (e.g., "audio/vocals.wav" -> "vocals.wav")
              link.download = file.path.split("/").pop();
              link.target = "_blank";
              document.body.appendChild(link);
              link.click();
              document.body.removeChild(link);
            }, index * 200); // 200ms gap between each file
          });
        }
        // Fallback for your old versions that were just a single ZIP
        else if (version.fileUrl) {
          const link = document.createElement("a");
          link.href = version.fileUrl;
          link.download = version.fileName || "project.zip";
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
        }
      }
    }
  }

  function formatSize(bytes) {
    if (!bytes) return "—";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  function formatDate(timestamp) {
    if (!timestamp) return "—";
    return format(timestamp.toDate(), "dd MMM yyyy, HH:mm");
  }

  if (loadingProject) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p className="text-gray-400 text-sm">Loading project...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white p-8 max-w-3xl mx-auto">
      <Toaster position="top-center" />

      <div className="flex justify-between items-center mb-8 border-b pb-4">
        <h1 className="text-2xl font-bold italic">SOUND SYNC</h1>
        <button
          onClick={() => navigate("/dashboard")}
          className="border border-gray-300 px-3 py-1 text-sm hover:bg-gray-50"
        >
          ← Back
        </button>
      </div>

      <div className="mb-8">
        <h2 className="text-xl font-semibold">{project?.name}</h2>
        <div className="flex items-center gap-3 mt-1">
          <span className="border border-black px-2 py-0.5 text-xs font-bold uppercase">
            {project?.format}
          </span>
          <span className="text-xs text-gray-500">
            {versions.length} Total Versions
          </span>
        </div>
      </div>

      {/* Manual Upload Section - Notified as Legacy */}
      <div className="bg-gray-50 border border-gray-200 p-4 mb-8 text-xs text-gray-600">
        <p>
          <strong>Note:</strong> Automated versioning is handled by the
          SoundSync Desktop App. Manual uploads are stored as ZIP snapshots.
        </p>
      </div>

      <div>
        <h3 className="text-base font-semibold mb-4 border-b pb-2">
          Version History
        </h3>
        {versions.length === 0 ? (
          <div className="border border-dashed border-gray-300 p-12 text-center">
            <p className="text-gray-400 text-sm">
              No history found. Open the desktop app to start syncing.
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            {versions.map((version, index) => (
              <div
                key={version.id}
                className="border border-gray-200 p-5 flex flex-col gap-3"
              >
                <div className="flex justify-between items-start">
                  <div>
                    <div className="flex items-center gap-2 mb-2">
                      {index === 0 && (
                        <span className="bg-blue-600 text-white text-[10px] font-bold px-2 py-0.5 rounded">
                          LATEST
                        </span>
                      )}
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded border ${version.source === "auto" ? "border-green-500 text-green-600" : "border-gray-400 text-gray-500"}`}
                      >
                        {version.source === "auto" ? "AUTO-SYNC" : "MANUAL"}
                      </span>
                    </div>
                    <p className="text-sm font-semibold text-gray-900">
                      {version.message}
                    </p>
                    <p className="text-[11px] text-gray-500 mt-1">
                      {formatDate(version.createdAt)} • {version.createdByEmail}
                    </p>
                  </div>
                  <button
                    onClick={() => handleDownload(version)}
                    className="bg-black text-white px-4 py-2 text-xs font-medium hover:bg-gray-800 transition-colors"
                  >
                    Download Version
                  </button>
                </div>

                {/* NEW: Manifest File List Display */}
                {version.manifest && (
                  <div className="mt-2 bg-gray-50 p-3 rounded border border-gray-100">
                    <p className="text-[10px] font-bold text-gray-400 uppercase mb-2">
                      Tracked Files ({version.manifest.length})
                    </p>
                    <div className="grid grid-cols-1 gap-1">
                      {version.manifest.slice(0, 5).map((file, fIdx) => (
                        <div
                          key={fIdx}
                          className="flex justify-between items-center text-[11px] text-gray-600"
                        >
                          <span className="truncate mr-4">📄 {file.path}</span>
                          <span className="shrink-0 text-gray-400">
                            {formatSize(file.size)}
                          </span>
                        </div>
                      ))}
                      {version.manifest.length > 5 && (
                        <p className="text-[10px] text-gray-400 italic mt-1">
                          + {version.manifest.length - 5} more files...
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
