
import mongoose from "mongoose";

const weeklyScheduleSchema = new mongoose.Schema(
  {
    dayOfWeek: {
      type: Number,
      required: true,
      min: 1,
      max: 7,
    },
    enabled: {
      type: Boolean,
      default: true,
    },
    startTime: {
      type: String,
      default: "09:30",
      trim: true,
    },
    endTime: {
      type: String,
      default: "17:30",
      trim: true,
    },
  },
  { _id: false }
);

const attendanceSettingSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      default: "workSchedule",
      unique: true,
    },
    // Giữ lại để tương thích dữ liệu lịch cũ
    startTime: {
      type: String,
      default: "08:30",
    },
    endTime: {
      type: String,
      default: "17:30",
    },
    weeklySchedule: {
      type: [weeklyScheduleSchema],
      default: () => [
        { dayOfWeek: 1, enabled: true, startTime: "09:30", endTime: "17:30" },
        { dayOfWeek: 2, enabled: true, startTime: "09:30", endTime: "17:30" },
        { dayOfWeek: 3, enabled: true, startTime: "09:30", endTime: "17:30" },
        { dayOfWeek: 4, enabled: true, startTime: "09:30", endTime: "17:30" },
        { dayOfWeek: 5, enabled: true, startTime: "09:30", endTime: "17:30" },
        { dayOfWeek: 6, enabled: true, startTime: "09:30", endTime: "12:30" },
        { dayOfWeek: 7, enabled: true, startTime: "09:30", endTime: "12:30" },
      ],
    },
  },
  {
    timestamps: true,
  }
);

const AttendanceSetting = mongoose.model(
  "AttendanceSetting",
  attendanceSettingSchema
);

export default AttendanceSetting;
