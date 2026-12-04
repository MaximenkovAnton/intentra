use std::io;
use std::os::windows::ffi::OsStrExt;
use std::path::Path;

use windows_sys::Win32::Foundation::{ERROR_SUCCESS, LocalFree};
use windows_sys::Win32::Security::Authorization::{
    EXPLICIT_ACCESS_W, GRANT_ACCESS, GetNamedSecurityInfoW, NO_MULTIPLE_TRUSTEE, SE_FILE_OBJECT,
    SetEntriesInAclW, SetNamedSecurityInfoW, TRUSTEE_IS_SID, TRUSTEE_IS_USER, TRUSTEE_W,
};
use windows_sys::Win32::Security::{
    DACL_SECURITY_INFORMATION, GetSecurityDescriptorControl, LookupAccountNameW,
    PROTECTED_DACL_SECURITY_INFORMATION, PSECURITY_DESCRIPTOR, SE_DACL_PROTECTED,
};

fn wide(path: &Path) -> Vec<u16> {
    path.as_os_str().encode_wide().chain([0]).collect()
}

fn current_user_sid() -> io::Result<Vec<u8>> {
    let username: Vec<u16> = std::env::var("USERNAME")
        .map_err(|error| io::Error::new(io::ErrorKind::NotFound, error.to_string()))?
        .encode_utf16()
        .chain([0])
        .collect();
    let mut sid_len = 0u32;
    let mut domain_len = 0u32;
    let mut sid_type = 0;
    unsafe {
        LookupAccountNameW(
            std::ptr::null(),
            username.as_ptr(),
            std::ptr::null_mut(),
            &mut sid_len,
            std::ptr::null_mut(),
            &mut domain_len,
            &mut sid_type,
        );
    }
    if sid_len == 0 {
        return Err(io::Error::last_os_error());
    }
    let mut sid = vec![0u8; sid_len as usize];
    let mut domain = vec![0u16; domain_len as usize];
    let found = unsafe {
        LookupAccountNameW(
            std::ptr::null(),
            username.as_ptr(),
            sid.as_mut_ptr().cast(),
            &mut sid_len,
            domain.as_mut_ptr(),
            &mut domain_len,
            &mut sid_type,
        )
    };
    if found == 0 {
        return Err(io::Error::last_os_error());
    }
    sid.truncate(sid_len as usize);
    Ok(sid)
}

pub fn write_private(path: &Path, bytes: &[u8]) -> io::Result<()> {
    use std::io::Write;
    let mut file = std::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(path)?;
    file.write_all(bytes)?;
    drop(file);
    let mut sid = current_user_sid()?;
    let access = EXPLICIT_ACCESS_W {
        grfAccessPermissions: 0x1F01FF,
        grfAccessMode: GRANT_ACCESS,
        grfInheritance: 0,
        Trustee: TRUSTEE_W {
            pMultipleTrustee: std::ptr::null_mut(),
            MultipleTrusteeOperation: NO_MULTIPLE_TRUSTEE,
            TrusteeForm: TRUSTEE_IS_SID,
            TrusteeType: TRUSTEE_IS_USER,
            ptstrName: sid.as_mut_ptr().cast(),
        },
    };
    let mut acl = std::ptr::null_mut();
    let built = unsafe { SetEntriesInAclW(1, &access, std::ptr::null(), &mut acl) };
    if built != ERROR_SUCCESS {
        return Err(io::Error::from_raw_os_error(built as i32));
    }
    let path_wide = wide(path);
    let applied = unsafe {
        SetNamedSecurityInfoW(
            path_wide.as_ptr(),
            SE_FILE_OBJECT,
            DACL_SECURITY_INFORMATION | PROTECTED_DACL_SECURITY_INFORMATION,
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            acl,
            std::ptr::null_mut(),
        )
    };
    unsafe { LocalFree(acl.cast()) };
    if applied != ERROR_SUCCESS {
        return Err(io::Error::from_raw_os_error(applied as i32));
    }
    Ok(())
}

// shortcut: check_private proves the DACL is protected, not each ACE; every write replaces the DACL.
pub fn check_private(path: &Path) -> Result<(), String> {
    let path_wide = wide(path);
    let mut descriptor: PSECURITY_DESCRIPTOR = std::ptr::null_mut();
    let read = unsafe {
        GetNamedSecurityInfoW(
            path_wide.as_ptr(),
            SE_FILE_OBJECT,
            DACL_SECURITY_INFORMATION,
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            std::ptr::null_mut(),
            &mut descriptor,
        )
    };
    if read != ERROR_SUCCESS {
        return Err(format!(
            "cannot read the file permissions: {}",
            io::Error::from_raw_os_error(read as i32)
        ));
    }
    let mut control = 0u16;
    let mut revision = 0u32;
    let ok = unsafe { GetSecurityDescriptorControl(descriptor, &mut control, &mut revision) };
    unsafe { LocalFree(descriptor.cast()) };
    if ok == 0 {
        return Err("cannot read the file permissions".to_string());
    }
    if control & SE_DACL_PROTECTED == 0 {
        return Err("inherits permissions; expected an owner-only DACL".to_string());
    }
    Ok(())
}
