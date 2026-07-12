/**
 * Mini LMS - REST API Client Service (Classic Script)
 */

class ApiClient {
  /**
   * Retrieves the configured Apps Script API Web App URL
   */
  static getApiUrl() {
    const url = localStorage.getItem('LMS_API_URL');
    if (!url) {
      console.warn('Apps Script Web App URL is not configured. Please configure it in Settings.');
    }
    return url || '';
  }

  /**
   * Check if client is offline
   */
  static isOffline() {
    return !navigator.onLine;
  }

  /**
   * Generic request method
   */
  static async request(action, method = 'GET', data = null) {
    const apiUrl = this.getApiUrl();
    if (!apiUrl) {
      throw new Error('API Web App URL is not set. Go to settings/config page.');
    }

    if (this.isOffline()) {
      throw new Error('You are currently offline. Please check your internet connection.');
    }

    // Set up Query Params
    let url = `${apiUrl}?action=${action}`;
    const token = localStorage.getItem('LMS_SESSION_TOKEN');
    if (token) {
      url += `&token=${encodeURIComponent(token)}`;
    }

    // Add general parameter elements
    if (method === 'GET' && data) {
      Object.keys(data).forEach(key => {
        url += `&${key}=${encodeURIComponent(data[key])}`;
      });
    }

    const options = {
      method: method,
      headers: {
        'Content-Type': 'text/plain;charset=utf-8'
      }
    };

    if (method === 'POST' && data) {
      if (token && !data.token) {
        data.token = token;
      }
      options.body = JSON.stringify(data);
    }

    try {
      const response = await fetch(url, options);
      if (!response.ok) {
        throw new Error(`HTTP Error: ${response.status}`);
      }
      const json = await response.json();
      if (!json.success) {
        throw new Error(json.error || 'Server request unsuccessful');
      }
      return json;
    } catch (err) {
      console.error(`API Error [${action}]:`, err);
      throw err;
    }
  }
}
