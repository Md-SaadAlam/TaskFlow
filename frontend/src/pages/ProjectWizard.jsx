import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { projectApi, workspaceApi } from '../api/endpoints';
import { getErrorMessage } from '../api/client';
import { TASK_PRIORITIES } from '../utils/constants';
import Loading from '../components/Loading';
import ErrorMessage from '../components/ErrorMessage';
import Icon from '../components/Icons';

const STEPS = ['Template', 'Project details', 'Starter tasks', 'Review'];

export default function ProjectWizard() {
  const navigate = useNavigate();
  const [templates, setTemplates] = useState([]);
  const [workspaces, setWorkspaces] = useState([]);
  const [members, setMembers] = useState([]);
  const [selectedTemplate, setSelectedTemplate] = useState(null);
  const [step, setStep] = useState(0);
  const [project, setProject] = useState({ name: '', description: '', workspace: '', startDate: '', dueDate: '' });
  const [tasks, setTasks] = useState([]);
  const [previewId, setPreviewId] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');

  useEffect(() => {
    Promise.all([projectApi.templates(), workspaceApi.list()])
      .then(([templateData, workspaceData]) => {
        setTemplates(templateData.templates);
        setWorkspaces(workspaceData.workspaces.filter((workspace) => workspace.canCreateProject));
        if (workspaceData.workspaces.some((workspace) => workspace.canCreateProject)) {
          setProject((current) => ({ ...current, workspace: workspaceData.workspaces.find((workspace) => workspace.canCreateProject)._id }));
        }
      })
      .catch((requestError) => setError(getErrorMessage(requestError)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!project.workspace) {
      setMembers([]);
      return;
    }
    workspaceApi.get(project.workspace)
      .then((data) => setMembers(data.members))
      .catch((requestError) => setFormError(getErrorMessage(requestError)));
  }, [project.workspace]);

  function chooseTemplate(template) {
    setSelectedTemplate(template);
    setTasks((template?.tasks || []).map((task, index) => ({
      id: `${Date.now()}-${index}`,
      title: task.title,
      priority: task.priority,
      assignee: '',
      dueDate: '',
    })));
    setProject((current) => ({ ...current, name: template ? template.name : '', description: template?.description || '' }));
    setFormError('');
    setStep(1);
  }

  function updateTask(id, key, value) {
    setTasks((current) => current.map((task) => task.id === id ? { ...task, [key]: value } : task));
  }

  function addTask() {
    setTasks((current) => [...current, {
      id: `${Date.now()}-${Math.random()}`,
      title: '',
      priority: 'Medium',
      assignee: '',
      dueDate: '',
    }]);
  }

  function canContinue() {
    if (step === 1) {
      if (!project.name.trim()) return setFormError('Enter a project name.'), false;
      if (!project.workspace) return setFormError('Choose a workspace.'), false;
      if (project.startDate && project.dueDate && project.dueDate < project.startDate) {
        return setFormError('Project due date cannot be before its start date.'), false;
      }
    }
    if (step === 2 && tasks.some((task) => !task.title.trim())) {
      return setFormError('Every starter task needs a title, or remove the empty task.'), false;
    }
    setFormError('');
    return true;
  }

  async function createProject() {
    setBusy(true);
    setFormError('');
    try {
      const result = await projectApi.createFromTemplate({
        templateId: selectedTemplate?.id || 'blank',
        ...project,
        name: project.name.trim(),
        description: project.description.trim(),
        startDate: project.startDate || null,
        dueDate: project.dueDate || null,
        tasks: tasks.map(({ title, priority, assignee, dueDate }) => ({
          title: title.trim(),
          priority,
          assignee: assignee || null,
          dueDate: dueDate || null,
        })),
      });
      navigate(`/projects/${result.project._id}`);
    } catch (requestError) {
      setFormError(getErrorMessage(requestError));
      setBusy(false);
    }
  }

  if (loading) return <Loading label="Loading project templates..." />;
  if (error) return <ErrorMessage message={error} />;
  if (workspaces.length === 0) {
    return <div className="space-y-4"><h1 className="page-title">Create a project</h1><p className="text-sm text-slate-400">Project creation is limited to company workspace owners.</p><Link className="btn-secondary inline-flex" to="/projects">Back to projects</Link></div>;
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link to="/projects" className="text-sm text-indigo-200 hover:text-white">Projects</Link>
          <h1 className="page-title mt-1">Start a project</h1>
          <p className="mt-1 text-sm text-slate-400">Choose a helpful starting point, then tailor it to your team.</p>
        </div>
        <ol className="flex flex-wrap gap-2" aria-label="Project creation steps">
          {STEPS.map((label, index) => <li key={label} aria-current={step === index ? 'step' : undefined} className={`rounded-full border px-3 py-1.5 text-xs ${step === index ? 'border-violet-300/40 bg-violet-400/15 text-violet-100' : 'border-white/10 text-slate-500'}`}>{index + 1}. {label}</li>)}
        </ol>
      </header>

      {step === 0 && (
        <section className="space-y-4">
          <button type="button" onClick={() => chooseTemplate(null)} className="glass-interactive w-full p-5 text-left">
            <span className="flex items-center gap-3"><Icon name="plus" className="h-5 w-5 text-indigo-200" /><span><b className="block text-slate-100">Blank project</b><span className="text-sm text-slate-400">Start from scratch and add your own tasks.</span></span></span>
          </button>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {templates.map((template) => (
              <article key={template.id} className="glass p-5">
                <p className="text-[11px] font-semibold uppercase tracking-[.16em] text-indigo-200">{template.category}</p>
                <h2 className="mt-2 text-base font-semibold text-slate-100">{template.name}</h2>
                <p className="mt-2 min-h-10 text-sm text-slate-400">{template.description}</p>
                <p className="mt-3 text-xs text-slate-500">{template.tasks.length} starter tasks</p>
                {previewId === template.id && <ul className="mt-3 space-y-1 border-t border-white/10 pt-3 text-xs text-slate-300">{template.tasks.map((task) => <li key={task.title}>• {task.title}</li>)}</ul>}
                <div className="mt-4 flex gap-2">
                  <button type="button" className="btn-secondary flex-1" onClick={() => setPreviewId(previewId === template.id ? '' : template.id)}>{previewId === template.id ? 'Hide preview' : 'Preview'}</button>
                  <button type="button" className="btn-primary flex-1" onClick={() => chooseTemplate(template)}>Use template</button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {step === 1 && (
        <section className="glass-lg max-w-3xl space-y-4 p-6">
          <h2 className="text-lg font-semibold text-slate-100">Project details</h2>
          <div><label className="label" htmlFor="wizard-name">Project name</label><input id="wizard-name" className="input" maxLength={80} value={project.name} onChange={(event) => setProject({ ...project, name: event.target.value })} /></div>
          <div><label className="label" htmlFor="wizard-description">Description</label><textarea id="wizard-description" className="input" rows={3} maxLength={1000} value={project.description} onChange={(event) => setProject({ ...project, description: event.target.value })} /></div>
          <div><label className="label" htmlFor="wizard-workspace">Workspace</label><select id="wizard-workspace" className="input" value={project.workspace} onChange={(event) => setProject({ ...project, workspace: event.target.value })}>{workspaces.map((workspace) => <option key={workspace._id} value={workspace._id}>{workspace.name}</option>)}</select></div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div><label className="label" htmlFor="wizard-start">Start date</label><input id="wizard-start" className="input" type="date" value={project.startDate} onChange={(event) => setProject({ ...project, startDate: event.target.value })} /></div>
            <div><label className="label" htmlFor="wizard-due">Due date</label><input id="wizard-due" className="input" type="date" value={project.dueDate} onChange={(event) => setProject({ ...project, dueDate: event.target.value })} /></div>
          </div>
        </section>
      )}

      {step === 2 && (
        <section className="glass-lg space-y-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-lg font-semibold text-slate-100">Review and assign starter tasks</h2><p className="text-sm text-slate-400">Edit titles, priorities, due dates, or responsibilities before creating.</p></div><button type="button" className="btn-secondary" onClick={addTask}><Icon name="plus" className="h-4 w-4" /> Add task</button></div>
          {!tasks.length && <p className="rounded-xl border border-dashed border-white/15 p-5 text-sm text-slate-400">No starter tasks yet. Add tasks that will help your team get started.</p>}
          <div className="space-y-3">
            {tasks.map((task, index) => <div key={task.id} className="grid gap-3 rounded-xl border border-white/10 bg-white/[0.025] p-4 md:grid-cols-[minmax(180px,1fr)_130px_180px_150px_auto]">
              <div><label className="label" htmlFor={`task-title-${task.id}`}>Task {index + 1}</label><input id={`task-title-${task.id}`} className="input" value={task.title} maxLength={120} onChange={(event) => updateTask(task.id, 'title', event.target.value)} /></div>
              <div><label className="label" htmlFor={`task-priority-${task.id}`}>Priority</label><select id={`task-priority-${task.id}`} className="input" value={task.priority} onChange={(event) => updateTask(task.id, 'priority', event.target.value)}>{TASK_PRIORITIES.map((priority) => <option key={priority}>{priority}</option>)}</select></div>
              <div><label className="label" htmlFor={`task-assignee-${task.id}`}>Assign to</label><select id={`task-assignee-${task.id}`} className="input" value={task.assignee} onChange={(event) => updateTask(task.id, 'assignee', event.target.value)}><option value="">Unassigned</option>{members.map((member) => <option key={member._id} value={member._id}>{member.name}</option>)}</select></div>
              <div><label className="label" htmlFor={`task-date-${task.id}`}>Due date</label><input id={`task-date-${task.id}`} className="input" type="date" value={task.dueDate} onChange={(event) => updateTask(task.id, 'dueDate', event.target.value)} /></div>
              <button type="button" aria-label={`Remove task ${index + 1}`} className="self-end rounded-lg p-2 text-rose-300 hover:bg-rose-400/10" onClick={() => setTasks((current) => current.filter((item) => item.id !== task.id))}>Remove</button>
            </div>)}
          </div>
        </section>
      )}

      {step === 3 && (
        <section className="glass-lg max-w-3xl space-y-5 p-6">
          <h2 className="text-lg font-semibold text-slate-100">Review before creating</h2>
          <dl className="grid gap-3 sm:grid-cols-2 text-sm"><div><dt className="text-slate-500">Project</dt><dd className="mt-1 text-slate-100">{project.name}</dd></div><div><dt className="text-slate-500">Workspace</dt><dd className="mt-1 text-slate-100">{workspaces.find((workspace) => workspace._id === project.workspace)?.name}</dd></div><div><dt className="text-slate-500">Template</dt><dd className="mt-1 text-slate-100">{selectedTemplate?.name || 'Blank project'}</dd></div><div><dt className="text-slate-500">Starter tasks</dt><dd className="mt-1 text-slate-100">{tasks.length}</dd></div></dl>
          <ul className="divide-y divide-white/10 rounded-xl border border-white/10">{tasks.map((task) => <li key={task.id} className="flex flex-wrap justify-between gap-2 px-4 py-3 text-sm"><span className="text-slate-100">{task.title}</span><span className="text-slate-400">{task.priority}{task.assignee ? ` · ${members.find((member) => member._id === task.assignee)?.name || 'Assigned'}` : ' · Unassigned'}</span></li>)}</ul>
        </section>
      )}

      {formError && <p className="max-w-3xl rounded-xl border border-rose-300/20 bg-rose-400/[0.06] px-4 py-3 text-sm text-rose-200" role="alert">{formError}</p>}
      {step > 0 && <div className="flex max-w-3xl justify-between">
        <button type="button" className="btn-secondary" disabled={busy} onClick={() => { setFormError(''); setStep((current) => current - 1); }}>Back</button>
        {step < 3
          ? <button type="button" className="btn-primary" onClick={() => { if (canContinue()) setStep((current) => current + 1); }}>Continue</button>
          : <button type="button" className="btn-primary" disabled={busy} onClick={createProject}>{busy ? 'Creating...' : 'Create project and tasks'}</button>}
      </div>}
    </div>
  );
}
