import React, { useState, useCallback } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  KeyRound,
  UserPlus,
  Pencil,
  Trash2,
  ShieldCheck,
  UserCheck,
  Lock,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  X,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '@/app/providers/AuthContext';
import { useApp } from '@/app/providers/AppContext';
import { usersApi, BackendUser, UserCreatePayload, UserUpdatePayload, queryClient, queryKeys } from '@/shared/api';

export function UserManagementSection() {
  const { user, updateCurrentUser } = useAuth();
  const { userRole, addLog } = useApp();

  const isRealSuperAdmin = user?.role === 'super_admin';
  const canManage = isRealSuperAdmin && userRole === 'super_admin';

  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const {
    data: users = [],
    isFetching: isLoading,
    refetch: refetchUsers,
  } = useQuery({
    queryKey: queryKeys.users,
    queryFn: async () => {
      const res = await usersApi.getList();
      return res.success && Array.isArray(res.data) ? res.data : [];
    },
    enabled: isRealSuperAdmin,
    staleTime: 60_000,
  });

  const setUsers = useCallback(
    (updater: (prev: BackendUser[]) => BackendUser[]) => {
      queryClient.setQueryData<BackendUser[]>(queryKeys.users, (old) => updater(old ?? []));
    },
    []
  );

  // Create form state
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createForm, setCreateForm] = useState<UserCreatePayload>({
    username: '',
    password: '',
    first_name: '',
    phone: '',
    role: 'admin',
    is_active: true,
  });
  const [showCreatePass, setShowCreatePass] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Edit modal state
  const [editingUser, setEditingUser] = useState<BackendUser | null>(null);
  const [editForm, setEditForm] = useState<UserUpdatePayload>({
    username: '',
    password: '',
    first_name: '',
    phone: '',
    role: 'admin',
    is_active: true,
  });
  const [showEditPass, setShowEditPass] = useState(false);

  const loadUsers = useCallback(async () => {
    if (!isRealSuperAdmin) return;
    setError(null);
    const result = await refetchUsers();
    if (result.error) {
      setError((result.error as any)?.message || "Foydalanuvchilar ro'yxatini yuklashda xatolik");
    }
  }, [isRealSuperAdmin, refetchUsers]);

  const showToast = (msg: string) => {
    setSuccessMsg(msg);
    setTimeout(() => setSuccessMsg(null), 3500);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createForm.username.trim() || !createForm.password.trim()) {
      setError('Login va parol kiritilishi shart');
      return;
    }
    setIsSubmitting(true);
    setError(null);
    try {
      const res = await usersApi.create({
        ...createForm,
        username: createForm.username.trim(),
      });
      if (res.success && res.data) {
        setUsers((prev) => [...prev, res.data]);
        addLog(`Yangi foydalanuvchi yaratildi: ${res.data.username} (${res.data.role})`);
        showToast(`"${res.data.username}" muvaffaqiyatli yaratildi`);
        setShowCreateModal(false);
        setCreateForm({
          username: '',
          password: '',
          first_name: '',
          phone: '',
          role: 'admin',
          is_active: true,
        });
      }
    } catch (err: any) {
      setError(err?.message || 'Foydalanuvchi yaratishda xatolik');
    } finally {
      setIsSubmitting(false);
    }
  };

  const openEdit = (u: BackendUser) => {
    setEditingUser(u);
    setEditForm({
      username: u.username,
      password: '',
      first_name: u.first_name || '',
      phone: u.phone || '',
      role: u.role,
      is_active: u.is_active,
    });
    setShowEditPass(false);
    setError(null);
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    if (!editForm.username?.trim()) {
      setError("Login bo'sh bo'lishi mumkin emas");
      return;
    }
    setIsSubmitting(true);
    setError(null);
    try {
      const payload: UserUpdatePayload = {
        username: editForm.username.trim(),
        first_name: editForm.first_name ?? '',
        phone: editForm.phone ?? '',
        role: editForm.role,
        is_active: editForm.is_active,
      };
      if (editForm.password && editForm.password.trim().length > 0) {
        payload.password = editForm.password;
      }

      const res = await usersApi.update(editingUser.id, payload);
      if (res.success && res.data) {
        const updated = res.data;
        setUsers((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
        if (editingUser.id === user?.userId || editingUser.username === user?.username) {
          const fullName = [updated.first_name, updated.last_name].filter(Boolean).join(' ').trim();
          updateCurrentUser({
            username: updated.username,
            role: updated.role,
            fullName: fullName || updated.username,
          });
        }
        addLog(
          `Foydalanuvchi tahrirlandi: ${updated.username}${payload.password ? ' (parol yangilandi)' : ''}`
        );
        showToast(`"${updated.username}" ma'lumotlari saqlandi`);
        setEditingUser(null);
      }
    } catch (err: any) {
      setError(err?.message || "Ma'lumotlarni yangilashda xatolik");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (u: BackendUser) => {
    if (u.id === user?.userId || u.username === user?.username) return;
    if (!window.confirm(`"${u.username}" foydalanuvchisini o'chirmoqchimisiz?`)) return;
    setError(null);
    try {
      await usersApi.delete(u.id);
      setUsers((prev) => prev.filter((item) => item.id !== u.id));
      addLog(`Foydalanuvchi o'chirildi: ${u.username}`);
      showToast(`"${u.username}" o'chirildi`);
    } catch (err: any) {
      setError(err?.message || "Foydalanuvchini o'chirishda xatolik");
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-extrabold text-base text-slate-900 dark:text-white">
              Foydalanuvchilar va Kirish Huquqlari (Admin / Super Admin)
            </h3>
            <p className="text-[11px] text-slate-400">
              Admin (Kassir) yaratish, o'zingiz va adminlar login-parolini tahrirlash
            </p>
          </div>
        </div>

        {canManage ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadUsers}
              disabled={isLoading}
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
              title="Yangilash"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setShowCreateModal(true);
              }}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 active:scale-95 shadow-md shadow-indigo-500/20 transition-all"
            >
              <UserPlus className="w-4 h-4" />
              Yangi Admin Qo'shish
            </button>
          </div>
        ) : (
          <span className="flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-800">
            <Lock className="w-3 h-3" /> Faqat Super Admin
          </span>
        )}
      </div>

      {successMsg && (
        <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-xs font-semibold">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {!canManage ? (
        <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/60 text-xs text-slate-500 flex items-center gap-2.5">
          <Lock className="w-4 h-4 text-amber-500 shrink-0" />
          <span>
            Login va parollarni boshqarish huquqi faqat <strong>Super Admin</strong> hisobiga berilgan.
          </span>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-slate-800/60 text-slate-500 uppercase text-[10px]">
              <tr>
                <th className="py-2.5 px-3 rounded-l-lg">Login</th>
                <th className="py-2.5 px-3">Ism / Familiya</th>
                <th className="py-2.5 px-3">Telefon</th>
                <th className="py-2.5 px-3">Rol</th>
                <th className="py-2.5 px-3">Holat</th>
                <th className="py-2.5 px-3 rounded-r-lg text-right">Amallar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {users.map((u) => {
                const isSelf = u.id === user?.userId || u.username === user?.username;
                return (
                  <tr key={u.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-3 font-bold text-slate-900 dark:text-white">
                      <div className="flex items-center gap-1.5">
                        <span>{u.username}</span>
                        {isSelf && (
                          <span className="px-1.5 py-0.5 text-[10px] rounded bg-indigo-100 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 font-semibold">
                            Siz
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-slate-600 dark:text-slate-300">
                      {u.first_name || '—'}
                    </td>
                    <td className="py-3 px-3 text-slate-500 font-mono">
                      {u.phone || '—'}
                    </td>
                    <td className="py-3 px-3">
                      {u.role === 'super_admin' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-purple-50 text-purple-700 border border-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800">
                          <ShieldCheck className="w-3 h-3" /> Super Admin
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800">
                          <UserCheck className="w-3 h-3" /> Kassir (Admin)
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3">
                      {u.is_active ? (
                        <span className="text-emerald-600 dark:text-emerald-400 font-semibold">Faol</span>
                      ) : (
                        <span className="text-rose-500 font-semibold">Nofaol</span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(u)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 dark:bg-slate-800 dark:hover:bg-indigo-950/60 dark:text-slate-200 dark:hover:text-indigo-300 font-semibold transition-colors"
                          title="Login/Parolni tahrirlash"
                        >
                          <Pencil className="w-3.5 h-3.5" /> Tahrirlash
                        </button>
                        {!isSelf && (
                          <button
                            type="button"
                            onClick={() => handleDelete(u)}
                            className="p-1.5 rounded-lg bg-slate-100 hover:bg-rose-50 text-slate-500 hover:text-rose-600 dark:bg-slate-800 dark:hover:bg-rose-950/60 dark:text-slate-400 dark:hover:text-rose-400 transition-colors"
                            title="O'chirish"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {users.length === 0 && !isLoading && (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-400">
                    Foydalanuvchilar topilmadi
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Create Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="font-extrabold text-base text-slate-900 dark:text-white flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-indigo-500" />
                Yangi Admin / Kassir Yaratish
              </h4>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Login (username) *
                </label>
                <input
                  type="text"
                  required
                  value={createForm.username}
                  onChange={(e) => setCreateForm({ ...createForm, username: e.target.value })}
                  placeholder="Masalan: kassir2"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Parol *
                </label>
                <div className="relative">
                  <input
                    type={showCreatePass ? 'text' : 'password'}
                    required
                    value={createForm.password}
                    onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })}
                    placeholder="Kamida 4 ta belgi"
                    className="w-full px-3 py-2 pr-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:border-indigo-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCreatePass((p) => !p)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    {showCreatePass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Ism / Familiya
                  </label>
                  <input
                    type="text"
                    value={createForm.first_name}
                    onChange={(e) => setCreateForm({ ...createForm, first_name: e.target.value })}
                    placeholder="Azizbek"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Telefon
                  </label>
                  <input
                    type="text"
                    value={createForm.phone}
                    onChange={(e) => setCreateForm({ ...createForm, phone: e.target.value })}
                    placeholder="+998901234567"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Rol
                </label>
                <select
                  value={createForm.role}
                  onChange={(e) =>
                    setCreateForm({ ...createForm, role: e.target.value as 'admin' | 'super_admin' })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:border-indigo-500"
                >
                  <option value="admin">Kassir (Admin)</option>
                  <option value="super_admin">Super Admin (Rahbar)</option>
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 rounded-xl font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2 rounded-xl font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60"
                >
                  {isSubmitting ? 'Saqlanmoqda...' : 'Yaratish'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Modal */}
      {editingUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="font-extrabold text-base text-slate-900 dark:text-white flex items-center gap-2">
                <Pencil className="w-4 h-4 text-indigo-500" />
                Tahrirlash: {editingUser.username}
              </h4>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleUpdate} className="space-y-3 text-xs">
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Login (username) *
                </label>
                <input
                  type="text"
                  required
                  value={editForm.username}
                  onChange={(e) => setEditForm({ ...editForm, username: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                  Yangi Parol (o'zgartirmasangiz bo'sh qoldiring)
                </label>
                <div className="relative">
                  <input
                    type={showEditPass ? 'text' : 'password'}
                    value={editForm.password || ''}
                    onChange={(e) => setEditForm({ ...editForm, password: e.target.value })}
                    placeholder="Yangi parol..."
                    className="w-full px-3 py-2 pr-9 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:border-indigo-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowEditPass((p) => !p)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    {showEditPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Ism / Familiya
                  </label>
                  <input
                    type="text"
                    value={editForm.first_name || ''}
                    onChange={(e) => setEditForm({ ...editForm, first_name: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:border-indigo-500"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Telefon
                  </label>
                  <input
                    type="text"
                    value={editForm.phone || ''}
                    onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:border-indigo-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 items-center">
                <div>
                  <label className="block font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Rol
                  </label>
                  <select
                    value={editForm.role}
                    disabled={editingUser.id === user?.userId || editingUser.username === user?.username}
                    onChange={(e) =>
                      setEditForm({ ...editForm, role: e.target.value as 'admin' | 'super_admin' })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-900 dark:text-white outline-none focus:border-indigo-500 disabled:opacity-60"
                  >
                    <option value="admin">Kassir (Admin)</option>
                    <option value="super_admin">Super Admin (Rahbar)</option>
                  </select>
                </div>

                <label className="flex items-center gap-2 pt-5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    disabled={editingUser.id === user?.userId || editingUser.username === user?.username}
                    checked={Boolean(editForm.is_active)}
                    onChange={(e) => setEditForm({ ...editForm, is_active: e.target.checked })}
                    className="w-4 h-4 rounded accent-indigo-600"
                  />
                  <span className="font-bold text-slate-700 dark:text-slate-300">Hisob faol</span>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="px-4 py-2 rounded-xl font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2 rounded-xl font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60"
                >
                  {isSubmitting ? 'Saqlanmoqda...' : 'Saqlash'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
