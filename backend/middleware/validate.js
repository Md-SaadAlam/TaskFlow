const { z } = require('zod');
const ApiError = require('../utils/ApiError');

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'must be a valid ObjectId');
const page = z.string().regex(/^[1-9]\d*$/, 'must be a positive integer').optional();
const limit = z.string().regex(/^[1-9]\d*$/, 'must be a positive integer').refine((value) => Number(value) <= 100, 'must be at most 100').optional();
const text = (max, min = 1) => z.string().trim().min(min).max(max);
const optionalText = (max) => z.string().trim().max(max).optional();
const email = z.string().trim().email().max(100);
const password = z.string().min(8).max(72);
const status = z.enum(['To Do', 'In Progress', 'In Review', 'Done']);
const priority = z.enum(['Low', 'Medium', 'High', 'Urgent']);
const date = z.string().datetime({ offset: true }).or(z.string().date()).nullable().optional();
const strictObject = (shape) => z.object(shape).strict();

const schemas = {
  empty: strictObject({}),
  register: strictObject({ name: text(50, 2), email, password, accountType: z.enum(['company', 'employee']).optional(), companyName: text(60, 2).optional() }),
  login: strictObject({ email, password: z.string().min(1).max(72), accountType: z.enum(['company', 'employee']).optional() }),
  workspaceCreate: strictObject({ name: text(60), description: optionalText(300) }),
  workspaceUpdate: strictObject({ name: text(60).optional(), description: optionalText(300) }).refine((body) => Object.keys(body).length > 0, 'At least one field is required'),
  memberAdd: strictObject({ email, role: z.enum(['admin', 'member']).optional() }),
  memberRole: strictObject({ role: z.enum(['admin', 'member']) }),
  projectCreate: strictObject({ workspace: objectId, name: text(80), description: optionalText(1000), startDate: date, dueDate: date }),
  projectUpdate: strictObject({ name: text(80).optional(), description: optionalText(1000), startDate: date, dueDate: date }).refine((body) => Object.keys(body).length > 0, 'At least one field is required'),
  projectTemplate: strictObject({ workspace: objectId, templateId: z.string().max(100).optional(), name: text(80), description: optionalText(1000), startDate: date, dueDate: date, tasks: z.array(strictObject({ title: text(120), description: optionalText(2000), priority: priority.optional(), dueDate: date, assignee: objectId.nullable().optional() })).max(100).optional() }),
  taskCreate: strictObject({ project: objectId, title: text(120), description: optionalText(2000), status: status.optional(), priority: priority.optional(), dueDate: date, assignee: objectId.nullable().optional() }),
  taskUpdate: strictObject({ title: text(120).optional(), description: optionalText(2000), status: status.optional(), priority: priority.optional(), dueDate: date, assignee: objectId.nullable().optional() }).refine((body) => Object.keys(body).length > 0, 'At least one field is required'),
  status: strictObject({ status }),
  comment: strictObject({ text: text(1000) }),
  profile: strictObject({ name: text(50, 2), companyName: text(60, 2).optional() }),
  passwordChange: strictObject({ currentPassword: z.string().min(1).max(72), newPassword: password }),
  query: z.object({ page, limit }).passthrough().superRefine((query, context) => {
    for (const [key, value] of Object.entries(query)) {
      if (typeof value !== 'string') {
        context.addIssue({ code: 'custom', path: [key], message: 'must be a single text value' });
      } else if (value.length > 500) {
        context.addIssue({ code: 'custom', path: [key], message: 'must be at most 500 characters' });
      }
    }
  }),
};

function validate({ body = schemas.empty, params, query } = {}) {
  return (req, res, next) => {
    const sections = [
      ['body', body],
      ['params', params || z.object(Object.fromEntries(Object.keys(req.params).map((key) => [key, key.endsWith('Id') || key === 'userId' ? objectId : z.string()]))).strict()],
      ['query', query || schemas.query],
    ];
    for (const [section, schema] of sections) {
      const parsed = schema.safeParse(req[section]);
      if (!parsed.success) {
        const details = parsed.error.issues.map((issue) => ({ field: [section, ...issue.path].join('.'), message: issue.message }));
        return next(new ApiError(400, 'Request validation failed.', 'VALIDATION_ERROR', details));
      }
      req[section] = parsed.data;
    }
    return next();
  };
}

module.exports = { validate, schemas, objectId };
