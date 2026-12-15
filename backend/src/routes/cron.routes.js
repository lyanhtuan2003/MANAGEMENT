
import express from "express";
import {
  autoCheckoutAttendance,
} from "../controllers/attendance.controller.js";

const router = express.Router();

router.get(
  "/attendance-auto-checkout",
  autoCheckoutAttendance
);

export default router;
