pub mod db;
pub mod error;
pub mod notes;
pub mod todos;

use tauri::Manager;

use crate::db::DbState;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let data_dir = app.path().app_data_dir()?;
            let db_path = data_dir.join("luminaflow.db");
            let db_state = DbState::open(&db_path)?;
            app.manage(db_state);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            db::get_settings,
            db::update_settings,
            notes::list_notebooks,
            notes::create_notebook,
            notes::update_notebook,
            notes::delete_notebook,
            notes::list_sections,
            notes::create_section,
            notes::update_section,
            notes::delete_section,
            notes::list_pages,
            notes::get_page,
            notes::create_page,
            notes::update_page,
            notes::delete_page,
            notes::set_page_tags,
            notes::list_all_tags,
            notes::rename_tag,
            notes::search_notes,
            notes::list_deleted_notes,
            notes::restore_notebook,
            notes::restore_section,
            notes::restore_page,
            notes::permanent_delete_notebook,
            notes::permanent_delete_section,
            notes::permanent_delete_page,
            notes::empty_deleted_notes,
            notes::reorder_notebooks,
            notes::reorder_sections,
            notes::reorder_pages,
            notes::copy_page_to_section,
            notes::move_page_to_section,
            notes::export::export_notes,
            todos::list_tasks,
            todos::create_task,
            todos::update_task,
            todos::delete_task,
            todos::restore_task,
            todos::permanent_delete_task,
            todos::empty_task_trash,
            todos::list_projects,
            todos::add_subtask,
            todos::toggle_subtask,
            todos::delete_subtask,
            todos::set_task_tags,
            todos::list_strategic_goals,
            todos::create_strategic_goal,
            todos::update_strategic_goal,
            todos::delete_strategic_goal,
            todos::log_strategic_checkin,
            todos::list_strategic_checkins,
            todos::get_strategic_goal_analytics
        ])
        .run(tauri::generate_context!())
        .expect("error while running LuminaFlow application");
}
