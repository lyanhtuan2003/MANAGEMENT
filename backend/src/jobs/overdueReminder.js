
import Project from "../models/Project.js";
import Notification from "../models/Notification.js";

const TIME_ZONE = "Asia/Ho_Chi_Minh";

// Lấy ngày hiện tại theo múi giờ Việt Nam
const getVietnamDateKey = (date = new Date()) => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const values = Object.fromEntries(
    parts.map((part) => [part.type, part.value])
  );

  return `${values.year}-${values.month}-${values.day}`;
};

// Định dạng ngày hiển thị
const formatVietnamDate = (date) => {
  if (!date) return "";

  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: TIME_ZONE,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(date));
};

// Kiểm tra ngày đã quá hạn chưa
const isOverdue = (date, todayKey) => {
  if (!date) return false;

  return getVietnamDateKey(new Date(date)) < todayKey;
};

// Tạo thông báo và tránh trùng lặp
const createDailyReminder = async ({
  recipient,
  type,
  title,
  message,
  projectId,
  taskId = null,
  reminderKey,
}) => {
  if (!recipient) return;

  try {
    await Notification.create({
      recipient,
      type,
      title,
      message,
      project: projectId,
      taskId,
      isRead: false,
      reminderKey,
    });

    return true;
  } catch (error) {
    // Đã có thông báo trong ngày
    if (error?.code === 11000) {
      return false;
    }

    console.error(
      "[OverdueReminder] Không thể tạo thông báo:",
      error
    );

    return false;
  }
};

// Hàm kiểm tra và tạo thông báo quá hạn
export const runOverdueReminderCheck = async () => {
  const todayKey = getVietnamDateKey();

  // Chỉ lấy dự án đang bật nhắc nhở và chưa hoàn thành
  const projects = await Project.find({
    overdueNotificationsEnabled: true,
    endDate: { $ne: null },
    status: { $ne: "completed" },
  }).select("_id name endDate createdBy status tasks");

  let projectReminders = 0;
  let taskReminders = 0;

  for (const project of projects) {
    // ==============================
    // NHẮC NHỞ DỰ ÁN QUÁ HẠN
    // ==============================

    if (isOverdue(project.endDate, todayKey)) {
      const recipientId =
        project.createdBy?._id || project.createdBy;

      const created = await createDailyReminder({
        recipient: recipientId,
        type: "project_overdue_daily",
        title: "Dự án đã quá hạn hoàn thành",
        message: `Dự án "${project.name}" đã quá thời hạn dự kiến ${formatVietnamDate(
          project.endDate
        )} nhưng chưa hoàn thành. Vui lòng kiểm tra và đôn đốc tiến độ.`,
        projectId: project._id,
        reminderKey: `project:${project._id}:${recipientId}:${todayKey}`,
      });

      if (created) projectReminders++;
    }

    // ==============================
    // NHẮC NHỞ CÔNG VIỆC QUÁ HẠN
    // ==============================

    for (const task of project.tasks || []) {
      if (
        !task.dueDate ||
        task.status === "done" ||
        !isOverdue(task.dueDate, todayKey)
      ) {
        continue;
      }

      // Người được giao việc và người giao việc
      const recipients = [
        task.assignee?._id || task.assignee,
        task.assignedBy?._id || task.assignedBy,
      ].filter(Boolean);

      // Loại bỏ người nhận trùng nhau
      const uniqueRecipients = [
        ...new Set(recipients.map(String)),
      ];

      for (const recipientId of uniqueRecipients) {
        const created = await createDailyReminder({
          recipient: recipientId,
          type: "task_overdue_daily",
          title: "Công việc đã quá hạn",
          message: `Công việc "${task.title}" trong dự án "${project.name}" đã quá hạn dự kiến ${formatVietnamDate(
            task.dueDate
          )} và chưa hoàn thành. Vui lòng ưu tiên xử lý.`,
          projectId: project._id,
          taskId: task._id,
          reminderKey: `task:${task._id}:${recipientId}:${todayKey}`,
        });

        if (created) taskReminders++;
      }
    }
  }

  const result = {
    date: todayKey,
    checkedProjects: projects.length,
    projectReminders,
    taskReminders,
  };

  console.log("[OverdueReminder] Kết quả:", result);

  return result;
};
