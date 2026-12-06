import React, { useCallback, useEffect, useState } from 'react';
import type {
  ExamResultSummary,
  InstitutionSettings,
  PublicExamItem,
  StudentSessionPayload,
} from './types/cbt';
import { StudentLoginPage } from './components/student/StudentLoginPage';
import { ExamWorkspacePage } from './components/student/ExamWorkspacePage';
import { ExamResultPage } from './components/student/ExamResultPage';
import { AdminLoginPage } from './components/admin/AdminLoginPage';
import { AdminDashboardPage } from './components/admin/AdminDashboardPage';

type AppRoute =
  | 'student_login'
  | 'exam_workspace'
  | 'exam_result'
  | 'admin_login'
  | 'admin_dashboard';

const DEFAULT_SETTINGS: InstitutionSettings = {
  id: 'default',
  schoolName: 'SMA Negeri 1 Nusantara',
  logoUrl: '/src/assets/images/school_crest_emblem_1796468282843.jpg',
  academicYear: '2025/2026',
  examEventName: 'Asesmen Akhir Sekolah 2026',
  passingScore: 75,
  updatedAt: new Date().toISOString(),
};

class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-slate-900 border border-red-500/60 rounded-xl p-6 space-y-3">
            <h1 className="text-lg font-bold text-red-300">Terjadi Gangguan Aplikasi</h1>
            <p className="text-sm text-slate-300">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-sm rounded-lg border border-slate-700"
            >
              Muat Ulang Halaman
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function App() {
  const [route, setRoute] = useState<AppRoute>(() => {
    const path = window.location.pathname;
    if (path.startsWith('/admin')) return 'admin_login';
    return 'student_login';
  });

  const [settings, setSettings] = useState<InstitutionSettings>(DEFAULT_SETTINGS);
  const [exams, setExams] = useState<PublicExamItem[]>([]);
  const [loadingBootstrap, setLoadingBootstrap] = useState(true);

  const [studentSession, setStudentSession] = useState<StudentSessionPayload | null>(null);
  const [examResult, setExamResult] = useState<ExamResultSummary | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);

  const loadBootstrap = useCallback(async () => {
    try {
      const res = await fetch('/api/public/bootstrap');
      if (res.ok) {
        const data = await res.json();
        if (data.settings) setSettings(data.settings);
        if (Array.isArray(data.exams)) setExams(data.exams);
      }
    } finally {
      setLoadingBootstrap(false);
    }
  }, []);

  useEffect(() => {
    void loadBootstrap();
  }, [loadBootstrap]);

  const navigate = useCallback((nextRoute: AppRoute, path: string) => {
    window.history.pushState({}, '', path);
    setRoute(nextRoute);
  }, []);

  useEffect(() => {
    const onPopState = () => {
      const path = window.location.pathname;
      if (path.startsWith('/admin')) {
        setRoute(adminToken ? 'admin_dashboard' : 'admin_login');
      } else if (studentSession && !examResult) {
        setRoute('exam_workspace');
      } else if (examResult) {
        setRoute('exam_result');
      } else {
        setRoute('student_login');
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [adminToken, studentSession, examResult]);

  if (loadingBootstrap) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-300 flex items-center justify-center text-sm">
        Memuat sistem ujian CBT...
      </div>
    );
  }

  return (
    <AppErrorBoundary>
      {route === 'student_login' && (
        <StudentLoginPage
          settings={settings}
          exams={exams}
          onLoginSuccess={(payload) => {
            setStudentSession(payload);
            setExamResult(null);
            navigate('exam_workspace', '/ujian/ruang');
          }}
          onGoToAdmin={() => {
            navigate(adminToken ? 'admin_dashboard' : 'admin_login', '/admin/login');
          }}
        />
      )}

      {route === 'exam_workspace' && studentSession && (
        <ExamWorkspacePage
          sessionPayload={studentSession}
          onExamCompleted={(result) => {
            setExamResult(result);
            setStudentSession(null);
            navigate('exam_result', '/ujian/selesai');
          }}
        />
      )}

      {route === 'exam_result' && examResult && (
        <ExamResultPage
          result={examResult}
          settings={settings}
          onLogout={() => {
            setExamResult(null);
            setStudentSession(null);
            void loadBootstrap();
            navigate('student_login', '/');
          }}
        />
      )}

      {route === 'admin_login' && (
        <AdminLoginPage
          settings={settings}
          onAuthenticated={(token) => {
            setAdminToken(token);
            navigate('admin_dashboard', '/admin/dashboard');
          }}
          onBackToStudent={() => navigate('student_login', '/')}
        />
      )}

      {route === 'admin_dashboard' && adminToken && (
        <AdminDashboardPage
          token={adminToken}
          onLogout={() => {
            setAdminToken(null);
            navigate('student_login', '/');
          }}
          onSettingsUpdated={() => void loadBootstrap()}
        />
      )}
    </AppErrorBoundary>
  );
}
