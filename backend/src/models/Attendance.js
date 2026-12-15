
import mongoose from "mongoose";

const attendanceSchema = new mongoose.Schema(
  {
    // THÔNG TIN NHÂN VIÊN
    employeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    employeeCode: {
      type: String,
      required: true,
      trim: true,
    },

    employeeName: {
      type: String,
      required: true,
      trim: true,
    },

    department: {
      type: String,
      default: "",
      trim: true,
    },

    // NGÀY CHẤM CÔNG
    date: {
      type: String,
      required: true,
      trim: true,
    },

    // LỊCH LÀM VIỆC ĐƯỢC CHỤP TẠI THỜI ĐIỂM CHẤM CÔNG
    scheduledStartTime: {
      type: String,
      default: "",
      trim: true,
    },

    scheduledEndTime: {
      type: String,
      default: "",
      trim: true,
    },

    // CHẤM CÔNG
    checkIn: {
      type: String,
      default: "",
      trim: true,
    },

    checkOut: {
      type: String,
      default: "",
      trim: true,
    },

    checkInAt: {
      type: Date,
      default: null,
    },

    checkOutAt: {
      type: Date,
      default: null,
    },

    // ĐI MUỘN / VỀ SỚM
    lateMinutes: {
      type: Number,
      default: 0,
      min: 0,
    },

    earlyLeaveMinutes: {
      type: Number,
      default: 0,
      min: 0,
    },

    // =====================================
    // QUẢN LÝ THỜI GIAN CHỜ TĂNG CA
    // =====================================

    // Thời điểm kết thúc 5 phút chờ sau giờ làm
    overtimeGraceEndsAt: {
      type: Date,
      default: null,
    },

    // Trạng thái tăng ca
    overtimeStatus: {
      type: String,
      enum: [
        "not_started",
        "active",
        "completed",
        "auto_closed",
      ],
      default: "not_started",
    },

    // Thời điểm nhân viên bắt đầu tăng ca
    overtimeStartedAt: {
      type: Date,
      default: null,
    },

    // Thời điểm nhân viên kết thúc tăng ca
    overtimeEndedAt: {
      type: Date,
      default: null,
    },

    // Tổng số phút tăng ca được ghi nhận
    overtimeMinutes: {
      type: Number,
      default: 0,
      min: 0,
    },

    // Nguồn chốt giờ ra
    checkoutType: {
      type: String,
      enum: ["manual", "auto", null],
      default: null,
    },

    // GHI CHÚ
    note: {
      type: String,
      default: "",
      trim: true,
    },
  },
  {
    timestamps: true,
  }
);

// Mỗi nhân viên chỉ có một bản ghi mỗi ngày
attendanceSchema.index(
  {
    employeeId: 1,
    date: 1,
  },
  {
    unique: true,
  }
);

// Hỗ trợ truy vấn theo ngày
attendanceSchema.index({
  date: 1,
});

// Hỗ trợ tìm các ca cần tự động chốt
attendanceSchema.index({
  checkOutAt: 1,
  overtimeStatus: 1,
  overtimeGraceEndsAt: 1,
});

const Attendance = mongoose.model(
  "Attendance",
  attendanceSchema
);

export default Attendance;
