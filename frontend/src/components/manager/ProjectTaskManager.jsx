
import { useCallback, useEffect, useRef, useState } from "react";
import "./ProjectTaskManager.css";
import {
  ArrowLeft,
  Plus,
  X,
  RefreshCw,
  Trash2,
  CalendarDays,
  UserRound,
  History,
  FileText,
  Image as ImageIcon,
  AlertTriangle,
} from "lucide-react";

const RAW_API_URL =
  import.meta.env.VITE_API_URL || "http://localhost:5000";

const API_URL = `${RAW_API_URL.replace(/\/+$/, "").replace(/\/api$/i, "")}/api`;

const getToken = () =>
  localStorage.getItem("token") ||
  localStorage.getItem("authToken") ||
  localStorage.getItem("accessToken");

const formatDate = (value) => {
  if (!value) return "Chưa đặt";

  const [year, month, day] = String(value).slice(0, 10).split("-");
  return `${day}/${month}/${year}`;
};

const formatDateTime = (value) => {
  if (!value) return "Không xác định";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Không xác định";

  return date.toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const getLocalDateString = () => {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
};

const isDateOverdue = (date) => {
  if (!date) return false;

  const dueDate = String(date).slice(0, 10);
  return dueDate < getLocalDateString();
};

const getId = (value) => {
  if (!value) return "";
  if (typeof value === "object") {
    return String(value._id || value.id || "");
  }
  return String(value);
};

const taskStatusLabels = {
  todo: "Chưa bắt đầu",
  doing: "Đang thực hiện",
  done: "Hoàn thành",
};

const initialTask = {
  title: "",
  description: "",
  assignee: "",
  startDate: "",
  dueDate: "",
};

export default function ProjectTaskManager({ projectId, onClose }) {
  const pageRef = useRef(null);
  const [project, setProject] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState("");
  const [deletingAttachmentId, setDeletingAttachmentId] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [showTaskForm, setShowTaskForm] = useState(false);
  const [form, setForm] = useState(initialTask);
  const [files, setFiles] = useState([]);
  const [taskToDelete, setTaskToDelete] = useState(null);
  const [attachmentToDelete, setAttachmentToDelete] = useState(null);
  const [showOverdueConfirm, setShowOverdueConfirm] = useState(false);
  const [historyTask, setHistoryTask] = useState(null);
  // ================= API =================
  useEffect(() => {
    const handleOutsideClick = (event) => {
      if (
        pageRef.current &&
        !pageRef.current.contains(event.target)
      ) {
        onClose?.();
      }
    };

    document.addEventListener("mousedown", handleOutsideClick);

    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
    };
  }, [onClose]);

  const apiRequest = useCallback(async (path, options = {}) => {
    const token = getToken();

    if (!token) {
      throw new Error("Phiên đăng nhập đã hết hạn.");
    }

    const response = await fetch(`${API_URL}${path}`, {
      ...options,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(options.headers || {}),
      },
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok || data.success === false) {
      throw new Error(data.message || "Không thể thực hiện yêu cầu.");
    }

    return data;
  }, []);

  const loadProject = useCallback(async () => {
    try {
      setLoading(true);
      setError("");

      const data = await apiRequest(
        `/projects/manager/${projectId}`
      );

      setProject(data.project || null);
    } catch (err) {
      setError(err.message || "Không thể tải chi tiết dự án.");
    } finally {
      setLoading(false);
    }
  }, [apiRequest, projectId]);

  useEffect(() => {
    loadProject();
  }, [loadProject]);

  useEffect(() => {
    if (!taskToDelete) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === "Escape" && !deletingId) {
        setTaskToDelete(null);
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [taskToDelete, deletingId]);

  const members = Array.isArray(project?.members)
    ? project.members
    : [];

  const tasks = Array.isArray(project?.tasks)
    ? project.tasks
    : [];

  const projectOverdue =
    project &&
    project.status !== "completed" &&
    isDateOverdue(project.endDate);
  // ================= FORM =================

  const updateField = (key, value) => {
    setForm((previous) => ({
      ...previous,
      [key]: value,
    }));
  };

  const openTaskForm = () => {
    setForm({
      ...initialTask,
      assignee: members.length ? getId(members[0]) : "",
    });

    setFiles([]);
    setError("");
    setMessage("");
    setShowTaskForm(true);
  };

  const submitTask = (event) => {
    event.preventDefault();

    if (!form.title.trim()) {
      setError("Vui lòng nhập tên nhiệm vụ.");
      return;
    }

    if (!form.assignee) {
      setError("Vui lòng chọn người được giao nhiệm vụ.");
      return;
    }

    if (
      form.startDate &&
      form.dueDate &&
      form.dueDate < form.startDate
    ) {
      setError("Hạn hoàn thành không được trước ngày bắt đầu.");
      return;
    }

    setError("");

    // Dự án quá hạn: yêu cầu xác nhận trước khi giao việc
    if (projectOverdue) {
      setShowOverdueConfirm(true);
      return;
    }

    executeSubmitTask();
  };

  const executeSubmitTask = async () => {
    try {
      setSaving(true);
      setError("");
      setMessage("");

      const formData = new FormData();

      formData.append("title", form.title.trim());
      formData.append("description", form.description);
      formData.append("assignee", form.assignee);
      formData.append("startDate", form.startDate);
      formData.append("dueDate", form.dueDate);

      files.forEach((file) => {
        formData.append("attachments", file);
      });

      const data = await apiRequest(
        `/projects/manager/${projectId}/tasks`,
        {
          method: "POST",
          body: formData,
        }
      );

      setShowOverdueConfirm(false);
      setShowTaskForm(false);
      setForm(initialTask);
      setFiles([]);

      setMessage(data.message || "Giao nhiệm vụ thành công.");

      await loadProject();
    } catch (err) {
      setError(err.message || "Không thể giao nhiệm vụ.");
    } finally {
      setSaving(false);
    }
  };

  // ================= XÓA NHIỆM VỤ =================

  const deleteTask = async () => {
    if (!taskToDelete) return;

    const taskId = taskToDelete._id;

    try {
      setDeletingId(taskId);
      setError("");
      setMessage("");

      const data = await apiRequest(
        `/projects/manager/${projectId}/tasks/${taskId}`,
        {
          method: "DELETE",
        }
      );

      setTaskToDelete(null);
      setMessage(data.message || "Đã xóa nhiệm vụ.");

      await loadProject();
    } catch (err) {
      setError(err.message || "Không thể xóa nhiệm vụ.");
    } finally {
      setDeletingId("");
    }
  };

  // ================= XÓA RIÊNG FILE =================


  const deleteAttachment = async () => {
    if (!attachmentToDelete) return;

    const { task, file } = attachmentToDelete;

    if (!file?._id) {
      setError("Không xác định được mã tệp đính kèm.");
      setAttachmentToDelete(null);
      return;
    }

    try {
      setDeletingAttachmentId(file._id);
      setError("");
      setMessage("");

      const data = await apiRequest(
        `/projects/manager/${projectId}/tasks/${task._id}/attachments/${file._id}`,
        { method: "DELETE" }
      );

      setAttachmentToDelete(null);
      setMessage(data.message || "Đã xóa tệp đính kèm.");

      await loadProject();
    } catch (err) {
      setError(err.message || "Không thể xóa tệp đính kèm.");
    } finally {
      setDeletingAttachmentId("");
    }
  };

  // ================= TIỆN ÍCH =================

  const getMemberName = (memberId) => {
    const member = members.find(
      (item) => getId(item) === getId(memberId)
    );

    return member?.name || member?.fullName || "Thành viên";
  };

  const getFileUrl = (file) => {
    if (!file) return "#";

    const url = file.url || file.path;

    if (!url) return "#";

    if (/^https?:\/\//i.test(url)) {
      return url;
    }

    return `${RAW_API_URL.replace(/\/+$/, "")}${url}`;
  };

  // ================= GIAO DIỆN =================

  return (
    <section className="ptm-page" ref={pageRef}>


      <div className="ptm-top">
        <button
          className="ptm-back"
          onClick={onClose}
          type="button"
        >
          <ArrowLeft size={15} />
          Quay lại dự án
        </button>

        <button
          className="ptm-primary"
          type="button"
          onClick={openTaskForm}
          disabled={loading || !project}
        >
          <Plus size={15} />
          Giao nhiệm vụ
        </button>
      </div>

      {error && (
        <div className="ptm-alert ptm-error">
          {error}
        </div>
      )}

      {message && (
        <div className="ptm-alert ptm-success">
          {message}
        </div>
      )}

      {loading ? (
        <div className="ptm-empty">
          Đang tải chi tiết dự án...
        </div>
      ) : !project ? (
        <div className="ptm-empty">
          Không tìm thấy dự án.
        </div>
      ) : (
        <>

          {projectOverdue && (
            <div className="ptm-overdue-alert">
              <AlertTriangle size={20} />

              <div>
                <strong>Dự án đã quá thời gian dự kiến hoàn thành!</strong>
                <p>
                  Hạn hoàn thành: {formatDate(project.endDate)}.
                  Vui lòng khẩn trương hoàn thành các công việc còn lại.
                </p>
              </div>
            </div>
          )}

          <div className="ptm-task-card ptm-project-info">
            <h2 className="ptm-project-title">
              {project.name}
            </h2>

            <p>
              {project.description || "Chưa có mô tả dự án."}
            </p>

            <div className="ptm-meta">
              <span>
                <CalendarDays size={13} />
                {formatDate(project.startDate)} – {formatDate(project.endDate)}
              </span>

              <span>
                <UserRound size={13} />
                {members.length} thành viên
              </span>
            </div>
          </div>

          <div className="ptm-summary">
            <div className="ptm-summary-card">
              <span>Tổng nhiệm vụ</span>
              <strong>{tasks.length}</strong>
            </div>

            <div className="ptm-summary-card">
              <span>Đang thực hiện</span>
              <strong>
                {tasks.filter((task) => task.status === "doing").length}
              </strong>
            </div>

            <div className="ptm-summary-card">
              <span>Đã hoàn thành</span>
              <strong>
                {tasks.filter((task) => task.status === "done").length}
              </strong>
            </div>
          </div>

          <h3 className="ptm-section-title">
            Danh sách nhiệm vụ
          </h3>

          {tasks.length === 0 ? (
            <div className="ptm-empty">
              Dự án chưa có nhiệm vụ. Nhấn “Giao nhiệm vụ” để bắt đầu.
            </div>
          ) : (
            <div className="ptm-task-list">
              {tasks.map((task) => {
                const progress = Math.min(
                  100,
                  Math.max(0, Number(task.progress) || 0)
                );

                return (
                  <article
                    className="ptm-task-card"
                    key={task._id}
                  >
                    <div className="ptm-task-head">
                      <div className="ptm-task-main">
                        <h3>{task.title}</h3>

                        <div className="ptm-meta">
                          <span>
                            <UserRound size={13} />
                            {getMemberName(task.assignee)}
                          </span>

                          <span>
                            <CalendarDays size={13} />
                            {formatDate(task.startDate)} – {formatDate(task.dueDate)}
                          </span>
                        </div>
                      </div>

                      <div className="ptm-task-actions">
                        <button
                          className="ptm-history-button"
                          type="button"
                          title="Xem lịch sử cập nhật"
                          onClick={() => setHistoryTask(task)}
                        >
                          <History size={15} />
                          <span>Lịch sử</span>
                          <span className="ptm-history-count">
                            {Array.isArray(task.progressHistory)
                              ? task.progressHistory.length
                              : 0}
                          </span>
                        </button>

                        <button
                          className="ptm-delete"
                          type="button"
                          title="Xóa nhiệm vụ"
                          disabled={deletingId === task._id}
                          onClick={() => setTaskToDelete(task)}
                        >
                          {deletingId === task._id ? (
                            <RefreshCw size={16} />
                          ) : (
                            <Trash2 size={16} />
                          )}
                        </button>
                      </div>
                    </div>

                    <p>
                      {task.description || "Không có mô tả."}
                    </p>

                    <div className="ptm-task-head ptm-task-progress-head">
                      <span className={`ptm-status ${task.status || "todo"}`}>
                        {taskStatusLabels[task.status] || "Chưa bắt đầu"}
                      </span>

                      <strong className="ptm-progress-value">
                        {progress}%
                      </strong>
                    </div>

                    <progress
                      className="ptm-progress-native"
                      max="100"
                      value={progress}
                      aria-label={`Tiến độ ${progress}%`}
                    />

                    {task.employeeNote && (
                      <p>
                        <strong>Ghi chú cập nhật:</strong>{" "}
                        {task.employeeNote}
                      </p>
                    )}

                    {Array.isArray(task.attachments) &&
                      task.attachments.length > 0 && (
                        <div className="ptm-files">
                          {task.attachments.map((file, index) => (
                            <div
                              className="ptm-file-item"
                              key={file._id || `${file.filename || file.path}-${index}`}
                            >
                              <a
                                href={getFileUrl(file)}
                                target="_blank"
                                rel="noreferrer"
                              >
                                {String(file.mimeType || "").startsWith("image/") ? (
                                  <ImageIcon size={14} />
                                ) : (
                                  <FileText size={14} />
                                )}

                                {file.originalName || "Tệp đính kèm"}
                              </a>

                              <button
                                type="button"
                                className="ptm-file-delete"
                                title="Xóa tệp đính kèm"
                                disabled={
                                  deletingAttachmentId === file._id ||
                                  Boolean(deletingId)
                                }
                                onClick={() => setAttachmentToDelete({ task, file })}
                              >
                                {deletingAttachmentId === file._id ? (
                                  <RefreshCw size={14} />
                                ) : (
                                  <Trash2 size={14} />
                                )}
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* MODAL LỊCH SỬ CẬP NHẬT TIẾN ĐỘ */}
      {historyTask && (
        <div
          className="ptm-overlay"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setHistoryTask(null);
            }
          }}
        >
          <div
            className="ptm-modal ptm-history-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ptm-history-title"
          >
            <div className="ptm-modal-head">
              <div>
                <h2 id="ptm-history-title">Lịch sử cập nhật tiến độ</h2>
                <p className="ptm-history-task-name">
                  {historyTask.title}
                </p>
              </div>

              <button
                className="ptm-close"
                type="button"
                onClick={() => setHistoryTask(null)}
                aria-label="Đóng lịch sử"
              >
                <X size={17} />
              </button>
            </div>

            {Array.isArray(historyTask.progressHistory) &&
            historyTask.progressHistory.length > 0 ? (
              <div className="ptm-history-list">
                {[...historyTask.progressHistory]
                  .sort(
                    (a, b) =>
                      new Date(b.updatedAt || 0) -
                      new Date(a.updatedAt || 0)
                  )
                  .map((entry, index) => {
                    const updater =
                      entry.updatedBy && typeof entry.updatedBy === "object"
                        ? entry.updatedBy
                        : null;

                    const progress = Math.min(
                      100,
                      Math.max(0, Number(entry.progress) || 0)
                    );

                    return (
                      <article
                        className="ptm-history-item"
                        key={entry._id || `${entry.updatedAt}-${index}`}
                      >
                        <div className="ptm-history-item-top">
                          <div className="ptm-history-person">
                            <span className="ptm-history-avatar">
                              <UserRound size={16} />
                            </span>
                            <div>
                              <strong>
                                {updater?.name || "Nhân viên"}
                              </strong>
                              {updater?.employeeCode && (
                                <small>{updater.employeeCode}</small>
                              )}
                            </div>
                          </div>

                          <time>
                            {formatDateTime(entry.updatedAt)}
                          </time>
                        </div>

                        <div className="ptm-history-progress-row">
                          <strong>{progress}%</strong>
                          <span className={`ptm-status ${entry.status || "todo"}`}>
                            {taskStatusLabels[entry.status] || "Chưa bắt đầu"}
                          </span>
                        </div>

                        <progress
                          className="ptm-progress-native"
                          max="100"
                          value={progress}
                          aria-label={`Tiến độ ${progress}%`}
                        />

                        <div className="ptm-history-note">
                          <span>Ghi chú cập nhật</span>
                          <p>
                            {entry.employeeNote?.trim()
                              ? entry.employeeNote
                              : "Không có ghi chú trong lần cập nhật này."}
                          </p>
                        </div>
                      </article>
                    );
                  })}
              </div>
            ) : (
              <div className="ptm-history-empty">
                <History size={25} />
                <strong>Chưa có lịch sử cập nhật</strong>
                <p>
                  Lịch sử sẽ xuất hiện khi nhân viên cập nhật tiến độ nhiệm vụ.
                </p>
              </div>
            )}

            <div className="ptm-modal-actions">
              <button
                className="ptm-secondary"
                type="button"
                onClick={() => setHistoryTask(null)}
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* FORM GIAO NHIỆM VỤ */}
      {showTaskForm && (
        <div
          className="ptm-overlay"
          onMouseDown={(event) => {
            if (
              event.target === event.currentTarget &&
              !saving
            ) {
              setShowTaskForm(false);
            }
          }}
        >
          <form
            className="ptm-modal"
            onSubmit={submitTask}
          >
            <div className="ptm-modal-head">
              <h2>Giao nhiệm vụ mới</h2>

              <button
                className="ptm-close"
                type="button"
                onClick={() => setShowTaskForm(false)}
                disabled={saving}
              >
                <X size={17} />
              </button>
            </div>

            <div className="ptm-form-grid">
              <div className="ptm-field full">
                <label>Tên nhiệm vụ *</label>

                <input
                  required
                  value={form.title}
                  onChange={(event) =>
                    updateField("title", event.target.value)
                  }
                  placeholder="Nhập tên nhiệm vụ"
                />
              </div>

              <div className="ptm-field full">
                <label>Mô tả chi tiết</label>

                <textarea
                  value={form.description}
                  onChange={(event) =>
                    updateField("description", event.target.value)
                  }
                  placeholder="Nội dung cần thực hiện, yêu cầu và kết quả mong muốn..."
                />
              </div>

              <div className="ptm-field full">
                <label>Giao cho thành viên *</label>

                <select
                  required
                  value={form.assignee}
                  onChange={(event) =>
                    updateField("assignee", event.target.value)
                  }
                >
                  <option value="">-- Chọn thành viên --</option>

                  {members.map((member) => (
                    <option
                      key={getId(member)}
                      value={getId(member)}
                    >
                      {member.name || member.fullName || "Thành viên"}
                      {member.employeeCode
                        ? ` - ${member.employeeCode}`
                        : ""}
                    </option>
                  ))}
                </select>

                {members.length === 0 && (
                  <small>
                    Hãy thêm thành viên vào dự án trước khi giao việc.
                  </small>
                )}
              </div>

              <div className="ptm-field">
                <label>Ngày bắt đầu</label>

                <input
                  type="date"
                  value={form.startDate}
                  onChange={(event) =>
                    updateField("startDate", event.target.value)
                  }
                />
              </div>

              <div className="ptm-field">
                <label>Hạn hoàn thành</label>

                <input
                  type="date"
                  min={form.startDate || undefined}
                  value={form.dueDate}
                  onChange={(event) =>
                    updateField("dueDate", event.target.value)
                  }
                />
              </div>

              <div className="ptm-field full">
                <label>Ảnh và tài liệu đính kèm</label>

                <input
                  type="file"
                  multiple
                  accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.zip"
                  onChange={(event) =>
                    setFiles(Array.from(event.target.files || []))
                  }
                />

                <small>
                  Tối đa 10 tệp, mỗi tệp không quá 10MB.
                </small>

                {files.length > 0 && (
                  <small>
                    Đã chọn: {files.map((file) => file.name).join(", ")}
                  </small>
                )}
              </div>
            </div>

            <div className="ptm-modal-actions">
              <button
                className="ptm-secondary"
                type="button"
                onClick={() => setShowTaskForm(false)}
                disabled={saving}
              >
                Hủy
              </button>

              <button
                className="ptm-primary"
                type="submit"
                disabled={saving || members.length === 0}
              >
                {saving ? "Đang giao..." : "Xác nhận giao việc"}
              </button>
            </div>
          </form>
        </div>
      )}

      {showOverdueConfirm && (
        <div className="ptm-overlay">
          <div
            className="ptm-modal ptm-overdue-confirm"
            role="dialog"
            aria-modal="true"
          >
            <div className="ptm-overdue-icon">
              <AlertTriangle size={27} />
            </div>

            <h2>Dự án đã quá hạn!</h2>

            <p>
              Dự án <strong>{project?.name}</strong> đã vượt quá
              thời gian dự kiến hoàn thành.
            </p>

            <p>
              Hạn hoàn thành: <strong>{formatDate(project?.endDate)}</strong>.
            </p>

            <p>
              Bạn vẫn có thể giao nhiệm vụ mới, nhưng cần xác nhận
              để tiếp tục.
            </p>

            <div className="ptm-modal-actions">
              <button
                type="button"
                className="ptm-secondary"
                disabled={saving}
                onClick={() => setShowOverdueConfirm(false)}
              >
                Quay lại
              </button>

              <button
                type="button"
                className="ptm-danger"
                disabled={saving}
                onClick={executeSubmitTask}
              >
                {saving ? "Đang giao việc..." : "Vẫn giao nhiệm vụ"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL XÁC NHẬN XÓA NHIỆM VỤ */}
      {taskToDelete && (
        <div
          className="ptm-overlay"
          role="presentation"
          onMouseDown={(event) => {
            if (
              event.target === event.currentTarget &&
              !deletingId
            ) {
              setTaskToDelete(null);
            }
          }}
        >
          <div
            className="ptm-modal ptm-confirm-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ptm-confirm-title"
          >
            <div className="ptm-confirm-icon">
              <AlertTriangle size={25} />
            </div>

            <h2
              className="ptm-confirm-title"
              id="ptm-confirm-title"
            >
              Xóa nhiệm vụ này?
            </h2>

            <p className="ptm-confirm-text">
              Bạn có chắc chắn muốn xóa nhiệm vụ này không?
              Dữ liệu nhiệm vụ và các file đính kèm sẽ bị xóa
              khỏi dự án và không thể khôi phục.
            </p>

            <div className="ptm-confirm-task">
              {taskToDelete.title || "Nhiệm vụ đã chọn"}
            </div>

            <div className="ptm-modal-actions">
              <button
                className="ptm-secondary"
                type="button"
                onClick={() => setTaskToDelete(null)}
                disabled={Boolean(deletingId)}
              >
                Hủy bỏ
              </button>

              <button
                className="ptm-danger"
                type="button"
                onClick={deleteTask}
                disabled={Boolean(deletingId)}
              >
                {deletingId ? (
                  <>
                    <RefreshCw size={14} />
                    Đang xóa...
                  </>
                ) : (
                  <>
                    <Trash2 size={14} />
                    Xóa nhiệm vụ
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {attachmentToDelete && (
        <div
          className="ptm-overlay"
          role="presentation"
          onMouseDown={(event) => {
            if (
              event.target === event.currentTarget &&
              !deletingAttachmentId
            ) {
              setAttachmentToDelete(null);
            }
          }}
        >
          <div
            className="ptm-modal ptm-file-confirm"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ptm-file-confirm-title"
          >
            <div className="ptm-file-confirm-icon">
              <AlertTriangle size={26} />
            </div>

            <h2
              className="ptm-file-confirm-title"
              id="ptm-file-confirm-title"
            >
              Xóa tệp đính kèm?
            </h2>

            <p className="ptm-file-confirm-description">
              Bạn có chắc chắn muốn xóa tệp này không?
              Tệp sẽ bị gỡ khỏi nhiệm vụ và yêu cầu xóa khỏi Cloudinary.
            </p>

            <div className="ptm-file-confirm-name">
              {String(
                attachmentToDelete.file.mimeType || ""
              ).startsWith("image/") ? (
                <ImageIcon size={17} />
              ) : (
                <FileText size={17} />
              )}

              <span>
                {attachmentToDelete.file.originalName || "Tệp đính kèm"}
              </span>
            </div>

            <div className="ptm-file-confirm-actions">
              <button
                className="ptm-file-cancel"
                type="button"
                disabled={Boolean(deletingAttachmentId)}
                onClick={() => setAttachmentToDelete(null)}
              >
                Hủy bỏ
              </button>

              <button
                className="ptm-file-confirm-delete"
                type="button"
                disabled={Boolean(deletingAttachmentId)}
                onClick={deleteAttachment}
              >
                {deletingAttachmentId ? (
                  <>
                    <RefreshCw size={14} />
                    Đang xóa...
                  </>
                ) : (
                  <>
                    <Trash2 size={14} />
                    Xác nhận xóa
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

    </section>
  );
}
