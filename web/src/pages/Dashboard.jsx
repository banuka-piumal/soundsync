import { useState, useEffect } from "react";
import { useForm } from "react-hook-form";
import {
  collection,
  addDoc,
  deleteDoc,
  doc,
  query,
  where,
  orderBy,
  onSnapshot,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "../firebase";
import { useAuth } from "../context/AuthContext";
import { useNavigate } from "react-router-dom";
import toast, { Toaster } from "react-hot-toast";
import { format } from "date-fns";

export default function Dashboard() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [projects, setProjects] = useState([]);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm();

  useEffect(() => {
    if (!user) return;

    console.log("Current Logged-in User UID:", user.uid);

    const q = query(
      collection(db, "projects"),
      where("owner", "==", user.uid),
      orderBy("createdAt", "desc"),
    );

    const unsub = onSnapshot(
      q,
      (snapshot) => {
        const fetchedProjects = snapshot.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        }));
        console.log("Projects found in Cloud:", fetchedProjects.length);
        setProjects(fetchedProjects);
        setLoadingProjects(false);
      },
      (error) => {
        console.error("Firestore Error:", error);
        toast.error("Cloud Sync Error: " + error.message);
        setLoadingProjects(false);
      },
    );
    return unsub;
  }, [user]);

  async function onCreateProject(data) {
    try {
      await addDoc(collection(db, "projects"), {
        name: data.name,
        format: data.format,
        owner: user.uid, // changed uid to owner because electron app
        ownerEmail: user.email,
        createdAt: serverTimestamp(),
        latestVersionId: null,
        status: "active",
      });
      toast.success("Project created!");
      reset();
      setShowForm(false);
    } catch (err) {
      toast.error("Failed to create project");
    }
  }

  async function handleDelete(projectId, projectName) {
    if (!window.confirm(`Delete "${projectName}"? This cannot be undone.`))
      return;
    try {
      await deleteDoc(doc(db, "projects", projectId));
      toast.success("Project deleted");
    } catch (err) {
      toast.error("Failed to delete project");
    }
  }

  async function handleLogout() {
    await logout();
    navigate("/login");
  }

  function formatDate(timestamp) {
    if (!timestamp) return "—";
    try {
      return format(timestamp.toDate(), "dd MMM yyyy");
    } catch (e) {
      return "Just now";
    }
  }

  return (
    <div className="min-h-screen bg-white p-8 max-w-3xl mx-auto">
      <Toaster position="top-center" />

      <div className="flex justify-between items-center mb-8 border-b pb-4">
        <h1 className="text-2xl font-bold italic tracking-tighter">
          SOUNDSYNC
        </h1>
        <div className="flex items-center gap-4">
          <span className="text-sm text-gray-500">{user?.email}</span>
          <button
            onClick={handleLogout}
            className="border border-gray-300 px-3 py-1 text-sm hover:bg-gray-50"
          >
            Logout
          </button>
        </div>
      </div>

      <div className="flex justify-between items-center mb-6">
        <h2 className="text-lg font-semibold">My Projects</h2>
        <button
          onClick={() => setShowForm(!showForm)}
          className="bg-black text-white px-4 py-2 text-sm hover:opacity-80"
        >
          {showForm ? "Cancel" : "+ New Project"}
        </button>
      </div>

      {showForm && (
        <div className="border border-gray-300 p-6 mb-6 bg-gray-50">
          <h3 className="text-sm font-semibold mb-4">Create New Project</h3>
          <form onSubmit={handleSubmit(onCreateProject)}>
            <div className="mb-4">
              <label className="block text-sm font-medium mb-1">
                Project Name
              </label>
              <input
                type="text"
                placeholder="e.g. Summer Beat Pack Vol 1"
                className="w-full border border-gray-300 p-2 text-sm focus:outline-none focus:border-black"
                {...register("name", { required: "Project name is required" })}
              />
              {errors.name && (
                <p className="text-red-500 text-xs mt-1">
                  {errors.name.message}
                </p>
              )}
            </div>
            <div className="mb-6">
              <label className="block text-sm font-medium mb-1">
                DAW Format
              </label>
              <select
                className="w-full border border-gray-300 p-2 text-sm focus:outline-none focus:border-black"
                {...register("format", { required: "Please select a format" })}
              >
                <option value="">-- Select format --</option>
                <option value="flp">FL Studio (.flp)</option>
                <option value="logicx">Logic Pro (.logicx)</option>
                <option value="ableton">Ableton (.als)</option>
              </select>
              {errors.format && (
                <p className="text-red-500 text-xs mt-1">
                  {errors.format.message}
                </p>
              )}
            </div>
            <button
              type="submit"
              disabled={isSubmitting}
              className="bg-black text-white px-4 py-2 text-sm disabled:opacity-50 w-full"
            >
              {isSubmitting ? "Creating..." : "Create Project"}
            </button>
          </form>
        </div>
      )}

      {loadingProjects ? (
        <p className="text-gray-400 text-sm">Loading projects from cloud...</p>
      ) : projects.length === 0 ? (
        <div className="border border-dashed border-gray-300 p-8 text-center">
          <p className="text-gray-400 text-sm">
            No projects synced yet. Create one here or via the Desktop Agent.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {projects.map((project) => (
            <div
              key={project.id}
              className="border border-gray-200 p-4 flex justify-between items-center hover:border-black transition-colors"
            >
              <div>
                <button
                  onClick={() => navigate(`/project/${project.id}`)}
                  className="text-base font-medium underline text-left hover:text-gray-600"
                >
                  {project.name}
                </button>
                <p className="text-xs text-gray-400 mt-1 flex items-center">
                  <span className="bg-gray-100 text-black px-1.5 py-0.5 text-[10px] font-bold mr-2 uppercase">
                    {project.format || "DAW"}
                  </span>
                  Synced {formatDate(project.createdAt)}
                </p>
              </div>
              <button
                onClick={() => handleDelete(project.id, project.name)}
                className="text-gray-400 hover:text-red-500 text-xs uppercase tracking-widest"
              >
                Delete
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
