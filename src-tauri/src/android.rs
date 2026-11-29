use super::*;
use jni::objects::{JObject, JString, JValue};
use jni::JNIEnv;

/// Keep the screen on only while the scanner's WebView is visible.
#[tauri::command]
async fn set_scan_awake(window: tauri::WebviewWindow, enabled: bool) -> Result<(), String> {
    if window.label() != "main" {
        return Err("扫码仅可在主窗口使用".into());
    }
    let (reply, result) = tokio::sync::oneshot::channel();
    window
        .with_webview(move |webview| {
            webview.jni_handle().exec(move |env, _, view| {
                let applied = env
                    .call_method(
                        view,
                        "setKeepScreenOn",
                        "(Z)V",
                        &[JValue::Bool(enabled.into())],
                    )
                    .map(|_| ())
                    .map_err(|e| e.to_string());
                let _ = reply.send(applied);
            });
        })
        .map_err(|e| e.to_string())?;
    tokio::time::timeout(Duration::from_secs(2), result)
        .await
        .map_err(|_| "无法设置扫码时屏幕常亮".to_string())?
        .map_err(|e| e.to_string())?
}


/// 在主 WebView 的 Activity 上执行 JNI 任务，统一超时与错误包装。
async fn exec_on_activity<T: Send + 'static>(
    window: &tauri::WebviewWindow,
    task: impl FnOnce(&mut JNIEnv, &JObject) -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    let (reply, result) = tokio::sync::oneshot::channel();
    window
        .with_webview(move |webview| {
            webview.jni_handle().exec(move |env, activity, _view| {
                let _ = reply.send(task(env, activity));
            });
        })
        .map_err(|error| format!("无法访问 Android 视图：{error}"))?;
    match tokio::time::timeout(Duration::from_secs(15), result).await {
        Ok(Ok(Ok(value))) => Ok(value),
        Ok(Ok(Err(error))) => Err(error),
        Ok(Err(_)) => Err("Android 通信通道已关闭".to_string()),
        Err(_) => Err("Android 文件操作超时".to_string()),
    }
}

/// 导出文件名只保留安全字符，允许中文与空格。
fn sanitize_android_file_name(name: &str) -> String {
    let cleaned: String = name
        .chars()
        .map(|character| match character {
            '/' | '\\' | ':' | '\0' => '_',
            other => other,
        })
        .collect();
    let trimmed = cleaned.trim();
    if trimmed.is_empty() {
        "export.bin".to_string()
    } else {
        trimmed.to_string()
    }
}

/// API 29+：通过 MediaStore 写入公共 Download 目录。
fn write_media_store_downloads(
    env: &mut JNIEnv,
    activity: &JObject,
    file_name: &str,
    mime: &str,
    bytes: &[u8],
) -> Result<String, String> {
    let resolver = env
        .call_method(activity, "getContentResolver", "()Landroid/content/ContentResolver;", &[])
        .map_err(|error| format!("读取系统下载服务失败：{error}"))?
        .l()
        .map_err(|error| format!("读取系统下载服务失败：{error}"))?;
    let values = env
        .new_object("android/content/ContentValues", "()V", &[])
        .map_err(|error| format!("准备文件信息失败：{error}"))?;
    let put_string = |env: &mut JNIEnv, values: &JObject, key: &str, value: &str| -> Result<(), String> {
        let jkey = env.new_string(key).map_err(|error| format!("准备文件信息失败：{error}"))?;
        let jvalue = env.new_string(value).map_err(|error| format!("准备文件信息失败：{error}"))?;
        env.call_method(
            values,
            "put",
            "(Ljava/lang/String;Ljava/lang/String;)V",
            &[JValue::Object(&jkey), JValue::Object(&jvalue)],
        )
        .map(|_| ())
        .map_err(|error| format!("写入文件信息失败：{error}"))
    };
    put_string(env, &values, "_display_name", file_name)?;
    put_string(env, &values, "mime_type", mime)?;
    put_string(env, &values, "relative_path", "Download/")?;
    let collection = env
        .get_static_field("android/provider/MediaStore$Downloads", "EXTERNAL_CONTENT_URI", "Landroid/net/Uri;")
        .map_err(|error| format!("定位下载目录失败：{error}"))?
        .l()
        .map_err(|error| format!("定位下载目录失败：{error}"))?;
    let uri = env
        .call_method(
            &resolver,
            "insert",
            "(Landroid/net/Uri;Landroid/content/ContentValues;)Landroid/net/Uri;",
            &[JValue::Object(&collection), JValue::Object(&values)],
        )
        .map_err(|error| format!("创建下载文件失败：{error}"))?
        .l()
        .map_err(|error| format!("创建下载文件失败：{error}"))?;
    if uri.is_null() {
        return Err("系统拒绝了写入下载目录的请求".into());
    }
    let output = env
        .call_method(&resolver, "openOutputStream", "(Landroid/net/Uri;)Ljava/io/OutputStream;", &[JValue::Object(&uri)])
        .map_err(|error| format!("打开下载文件失败：{error}"))?
        .l()
        .map_err(|error| format!("打开下载文件失败：{error}"))?;
    let jbytes = env
        .byte_array_from_slice(bytes)
        .map_err(|error| format!("准备导出数据失败：{error}"))?;
    let jbytes = JObject::from(jbytes);
    env.call_method(&output, "write", "([B)V", &[JValue::Object(&jbytes)])
        .map_err(|error| format!("写入导出数据失败：{error}"))?;
    env.call_method(&output, "flush", "()V", &[]).map_err(|error| format!("写入导出数据失败：{error}"))?;
    env.call_method(&output, "close", "()V", &[]).map_err(|error| format!("写入导出数据失败：{error}"))?;
    let jpath = env
        .call_method(&uri, "toString", "()Ljava/lang/String;", &[])
        .map_err(|error| format!("读取导出路径失败：{error}"))?
        .l()
        .map_err(|error| format!("读取导出路径失败：{error}"))?;
    let path: String = env
        .get_string(&JString::from(jpath))
        .map_err(|error| format!("读取导出路径失败：{error}"))?
        .to_string_lossy()
        .into_owned();
    Ok(path)
}

/// API 28 兜底：写入应用专属外部目录，无需存储权限。
fn write_app_external(
    env: &mut JNIEnv,
    activity: &JObject,
    file_name: &str,
    bytes: &[u8],
) -> Result<String, String> {
    let jdir = env
        .new_string("Download")
        .map_err(|error| format!("准备导出目录失败：{error}"))?;
    let dir = env
        .call_method(activity, "getExternalFilesDir", "(Ljava/lang/String;)Ljava/io/File;", &[JValue::Object(&jdir)])
        .map_err(|error| format!("访问应用外部目录失败：{error}"))?
        .l()
        .map_err(|error| format!("访问应用外部目录失败：{error}"))?;
    if dir.is_null() {
        return Err("无法访问应用外部存储".into());
    }
    let jpath = env
        .call_method(&dir, "getAbsolutePath", "()Ljava/lang/String;", &[])
        .map_err(|error| format!("读取导出目录失败：{error}"))?
        .l()
        .map_err(|error| format!("读取导出目录失败：{error}"))?;
    let dir_path: String = env
        .get_string(&JString::from(jpath))
        .map_err(|error| format!("读取导出目录失败：{error}"))?
        .to_string_lossy()
        .into_owned();
    std::fs::create_dir_all(&dir_path).map_err(|error| format!("创建导出目录失败：{error}"))?;
    let full = format!("{}/{}", dir_path.trim_end_matches('/'), file_name);
    std::fs::write(&full, bytes).map_err(|error| format!("写入导出文件失败：{error}"))?;
    Ok(full)
}

fn android_write_export(
    env: &mut JNIEnv,
    activity: &JObject,
    file_name: &str,
    mime: &str,
    bytes: &[u8],
) -> Result<String, String> {
    let sdk = env
        .get_static_field("android/os/Build$VERSION", "SDK_INT", "I")
        .map_err(|error| format!("读取系统版本失败：{error}"))?
        .i()
        .map_err(|error| format!("读取系统版本失败：{error}"))?;
    if sdk >= 29 {
        write_media_store_downloads(env, activity, file_name, mime, bytes)
    } else {
        write_app_external(env, activity, file_name, bytes)
    }
}

/// 把任意字节写入公共下载目录（API 29+）或应用专属目录（API 28）。
#[tauri::command]
async fn save_export_file(
    window: tauri::WebviewWindow,
    file_name: String,
    mime: String,
    base64_data: String,
) -> Result<serde_json::Value, String> {
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(base64_data.as_bytes())
        .map_err(|error| format!("导出数据解码失败：{error}"))?;
    let file_name = sanitize_android_file_name(&file_name);
    let mime = if mime.trim().is_empty() {
        "application/octet-stream".to_string()
    } else {
        mime.trim().to_string()
    };
    match exec_on_activity(&window, move |env, activity| {
        android_write_export(env, activity, &file_name, &mime, &bytes)
    })
    .await
    {
        Ok(path) => Ok(json!({ "success": true, "filePath": path })),
        Err(error) => Ok(json!({ "success": false, "error": error })),
    }
}

/// 用系统浏览器/应用打开外部链接（替代桌面端的 shell open）。
pub async fn android_open_external(window: &tauri::WebviewWindow, url: String) -> Result<(), String> {
    exec_on_activity(window, move |env, activity| {
        let jurl = env.new_string(&url).map_err(|error| format!("准备链接失败：{error}"))?;
        let uri = env
            .call_static_method("android/net/Uri", "parse", "(Ljava/lang/String;)Landroid/net/Uri;", &[JValue::Object(&jurl)])
            .map_err(|error| format!("解析链接失败：{error}"))?
            .l()
            .map_err(|error| format!("解析链接失败：{error}"))?;
        let jaction = env
            .new_string("android.intent.action.VIEW")
            .map_err(|error| format!("准备链接失败：{error}"))?;
        let intent = env
            .new_object(
                "android/content/Intent",
                "(Ljava/lang/String;Landroid/net/Uri;)V",
                &[JValue::Object(&jaction), JValue::Object(&uri)],
            )
            .map_err(|error| format!("准备打开请求失败：{error}"))?;
        env.call_method(activity, "startActivity", "(Landroid/content/Intent;)V", &[JValue::Object(&intent)])
            .map(|_| ())
            .map_err(|error| format!("无法打开链接：{error}"))
    })
    .await
}

#[tauri::mobile_entry_point]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let config = app.path().app_config_dir()?.join("safemode.json");
            app.manage(SafeModeState {
                status: Mutex::new(read_safe_mode_status(&config)),
            });
            // Android cannot write alongside the APK. Use its persistent app-private directory.
            let store = EncryptedStore::load(app_data_path(&app.path().app_data_dir()?));
            manage_core_store(app, store);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            storage_get,
            storage_set,
            storage_delete,
            storage_clear,
            safe_mode_status,
            core_grant_token,
            core_revoke_principal,
            core_state_set,
            core_draw_execute,
            core_prize_execute,
            core_card_commit,
            core_maintenance_execute,
            export_encrypted_data,
            import_encrypted_data,
            export_sync_data,
            tts_http_request,
            check_update,
            fetch_announcements,
            fetch_plugin_bytes,
            open_external,
            load_names,
            load_changelog,
            system_accent,
            set_scan_awake,
            save_export_file
        ])
        .run(tauri::generate_context!())
        .expect("error while running Android application");
}
