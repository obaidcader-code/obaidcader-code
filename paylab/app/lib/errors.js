export class ApiError extends Error {
  constructor(status, code, message, fields) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }

  toJSON() {
    return { code: this.code, message: this.message, ...(this.fields && { fields: this.fields }) };
  }
}
