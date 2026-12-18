import { supabase } from './supabase';

export type PermissionName =
  | 'camera'
  | 'microphone'
  | 'gallery'
  | 'documents'
  | 'notifications'
  | 'contacts'
  | 'location';

export type PermissionStatus = 'granted' | 'denied' | 'permanently_denied' | 'revoked' | 'prompt';

export async function recordPermissionEvent(
  userId: string,
  permissionName: PermissionName,
  status: PermissionStatus,
  feature: string
) {
  await Promise.all([
    supabase
      .from('user_permissions')
      .upsert(
        { user_id: userId, permission_name: permissionName, status, updated_at: new Date().toISOString() },
        { onConflict: 'user_id,permission_name' }
      ),
    supabase.from('permission_audit_logs').insert({
      user_id: userId,
      permission_name: permissionName,
      action: status === 'prompt' ? 'requested' : status,
      feature,
    }),
  ]);
}

export async function recordDeviceSession(userId: string) {
  const label = navigator.userAgent.includes('Android') ? 'Android Phone' : 'Web Browser';
  const platform = navigator.userAgent.includes('Android') ? 'android' : 'web';
  const { data: dev } = await supabase
    .from('user_devices')
    .insert({ user_id: userId, device_name: label, platform })
    .select('id')
    .single();
  await supabase.from('user_sessions').insert({
    user_id: userId,
    device_id: dev?.id || null,
    device_label: label,
    is_active: true,
  });
}
