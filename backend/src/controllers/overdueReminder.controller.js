
import {
  runOverdueReminderCheck,
} from "../jobs/overdueReminder.js";

export const runOverdueReminder = async (req, res) => {
  try {
    const result = await runOverdueReminderCheck();

    return res.status(200).json({
      success: true,
      message: "Đã kiểm tra và tạo thông báo quá hạn.",
      data: result,
    });
  } catch (error) {
    console.error("Overdue reminder error:", error);

    return res.status(500).json({
      success: false,
      message: "Không thể kiểm tra thông báo quá hạn.",
    });
  }
};
