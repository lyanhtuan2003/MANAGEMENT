
import express from "express";

import {
  autoCheckoutAttendance,
} from "../controllers/attendance.controller.js";

import {
  runOverdueReminder,
} from "../controllers/overdueReminder.controller.js";

const router = express.Router();

// Xác thực yêu cầu từ cron-job.org
const verifyCronSecret = (req, res, next) => {
  const secret = process.env.CRON_SECRET;
  const providedSecret = req.get("x-cron-secret");

  if (!secret || providedSecret !== secret) {
    return res.status(401).json({
      success: false,
      message: "Không có quyền thực hiện tác vụ này.",
    });
  }

  next();
};

// Tự động kết thúc chấm công
router.get(
  "/attendance-auto-checkout",
  autoCheckoutAttendance
);

// Kiểm tra dự án và công việc quá hạn
router.get(
  "/overdue-reminder",
  verifyCronSecret,
  runOverdueReminder
);

export default router;
