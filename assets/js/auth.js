/**
 * Mini LMS - Client Authentication & Security (Classic Script)
 */

class AuthService {
  /**
   * Helper to compute SHA-256 hash of a string
   */
  static async hashPassword(password, salt) {
    const encoder = new TextEncoder();
    const data = encoder.encode(password + salt);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
  }

  /**
   * Register a new Student account
   */
  static async register({ studentId, fullName, email, password }) {
    // ใช้ email เป็นเกลือความปลอดภัยเพื่อให้สอดคล้องกับขั้นตอนล็อกอิน
    const salt = email.trim().toLowerCase();
    const passwordHash = await this.hashPassword(password, salt);
    
    return await ApiClient.request('register', 'POST', {
      studentId: studentId.trim(),
      fullName: fullName.trim(),
      email: email.trim().toLowerCase(),
      passwordHash: passwordHash,
      salt: salt
    });
  }

  /**
   * Login User and save Session
   */
  static async login({ email, password }) {
    const emailSalt = email.trim().toLowerCase();
    const passwordHash = await this.hashPassword(password, emailSalt);
    
    const res = await ApiClient.request('login', 'POST', {
      email: email.trim().toLowerCase(),
      passwordHash: passwordHash
    });

    if (res.success && res.token) {
      localStorage.setItem('LMS_SESSION_TOKEN', res.token);
      localStorage.setItem('LMS_USER_ROLE', res.role);
      localStorage.setItem('LMS_USER_EMAIL', res.email);
      localStorage.setItem('LMS_USER_NAME', res.fullName);
      localStorage.setItem('LMS_STUDENT_ID', res.studentId);
    }
    return res;
  }

  /**
   * Check if User is Logged In
   */
  static isLoggedIn() {
    return !!localStorage.getItem('LMS_SESSION_TOKEN');
  }

  /**
   * Get Current User Role
   */
  static getUserRole() {
    return localStorage.getItem('LMS_USER_ROLE') || 'Student';
  }

  /**
   * Get Current User Info
   */
  static getUserInfo() {
    return {
      token: localStorage.getItem('LMS_SESSION_TOKEN'),
      role: localStorage.getItem('LMS_USER_ROLE'),
      email: localStorage.getItem('LMS_USER_EMAIL'),
      fullName: localStorage.getItem('LMS_USER_NAME'),
      studentId: localStorage.getItem('LMS_STUDENT_ID')
    };
  }

  /**
   * Logout User
   */
  static logout() {
    localStorage.removeItem('LMS_SESSION_TOKEN');
    localStorage.removeItem('LMS_USER_ROLE');
    localStorage.removeItem('LMS_USER_EMAIL');
    localStorage.removeItem('LMS_USER_NAME');
    localStorage.removeItem('LMS_STUDENT_ID');
    
    Object.keys(localStorage).forEach(key => {
      if (key.startsWith('LMS_EXAM_PROGRESS_')) {
        localStorage.removeItem(key);
      }
    });

    window.location.hash = '#login';
  }
}
