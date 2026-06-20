/**
 * ProfilePage.jsx — View and edit user profile, upload avatar, view stats
 */
import { useState, useEffect, useRef } from "react";
import api from "../api/axios";
import { useAuth } from "../context/AuthContext";
import { User, Mail, Hash, MapPin, Calendar, Image as ImageIcon, Camera, Phone, Info } from "lucide-react";

export default function ProfilePage() {
  const { user, updateUser } = useAuth();
  const [profile, setProfile] = useState(null);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [formData, setFormData] = useState({});
  const fileInputRef = useRef(null);

  useEffect(() => {
    fetchProfileAndStats();
  }, []);

  const fetchProfileAndStats = async () => {
    try {
      const [profRes, statsRes] = await Promise.all([
        api.get("/profile"),
        api.get("/profile/stats"),
      ]);
      setProfile(profRes.data.profile);
      setFormData({
        fullName: profRes.data.profile.fullName || "",
        username: profRes.data.profile.username || "",
        phoneNumber: profRes.data.profile.phoneNumber || "",
        dateOfBirth: profRes.data.profile.dateOfBirth ? profRes.data.profile.dateOfBirth.split("T")[0] : "",
        gender: profRes.data.profile.gender || "",
        address: profRes.data.profile.address || "",
        city: profRes.data.profile.city || "",
        state: profRes.data.profile.state || "",
        country: profRes.data.profile.country || "",
        bio: profRes.data.profile.bio || "",
      });
      setStats(statsRes.data.stats);
    } catch (err) {
      setError("Failed to load profile data.");
    } finally {
      setLoading(false);
    }
  };

  const handleInputChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError("");
    setSuccess("");
    try {
      // Filter out empty strings if they weren't set before
      const payload = Object.fromEntries(
        Object.entries(formData).filter(([_, v]) => v !== "")
      );
      const res = await api.put("/profile", payload);
      setProfile({ ...profile, ...res.data.user });
      updateUser({ fullName: res.data.user.full_name, username: res.data.user.username });
      setSuccess("Profile updated successfully.");
      setTimeout(() => setSuccess(""), 3000);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleAvatarUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const formData = new FormData();
    formData.append("avatar", file);
    setError("");
    setSuccess("");

    try {
      const res = await api.post("/profile/avatar", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      setProfile({ ...profile, profilePhoto: res.data.profilePhoto });
      updateUser({ profilePhoto: res.data.profilePhoto });
      setSuccess("Profile photo updated.");
    } catch (err) {
      setError(err.message || "Failed to upload photo.");
    }
    // reset input
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  if (loading) return <div className="container" style={{ padding: "40px", textAlign: "center" }}><div className="spinner" /></div>;

  return (
    <div className="container fade-in" style={{ padding: "32px 24px", maxWidth: "1000px" }}>
      <h1 style={{ marginBottom: "24px", fontSize: "1.8rem" }}>Profile Settings</h1>

      {error && <div className="alert alert-error mb-4">{error}</div>}
      {success && <div className="alert alert-success mb-4">{success}</div>}

      <div className="grid-3" style={{ display: "grid", gridTemplateColumns: "300px 1fr", gap: "24px" }}>
        {/* Left Column: Avatar & Quick Info */}
        <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
          <div className="glass-card" style={{ padding: "24px", textAlign: "center" }}>
            <div style={{ position: "relative", display: "inline-block", marginBottom: "16px" }}>
              <div className="avatar avatar-xxl" style={{ margin: "0 auto", border: "4px solid var(--border)" }}>
                {profile?.profilePhoto ? (
                  <img src={`/api/profile/avatar/${profile.profilePhoto}`} alt="Avatar" />
                ) : (
                  <User size={48} />
                )}
              </div>
              <button
                onClick={() => fileInputRef.current?.click()}
                className="btn btn-primary"
                style={{
                  position: "absolute", bottom: 0, right: 0,
                  padding: "8px", borderRadius: "50%", width: "36px", height: "36px",
                  display: "flex", alignItems: "center", justifyContent: "center"
                }}
                title="Upload Photo"
              >
                <Camera size={16} />
              </button>
              <input type="file" ref={fileInputRef} style={{ display: "none" }} accept="image/*" onChange={handleAvatarUpload} />
            </div>

            <h2 style={{ margin: "0 0 4px", fontSize: "1.2rem" }}>{profile?.fullName || "No Name Set"}</h2>
            <div style={{ color: "var(--text-muted)", fontSize: "0.9rem", marginBottom: "16px" }}>
              {profile?.userId}
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "12px", textAlign: "left" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "10px", fontSize: "0.85rem", color: "var(--text-secondary)" }}>
                <Mail size={16} /> {profile?.email}
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "10px", fontSize: "0.85rem", color: "var(--text-secondary)" }}>
                <Shield size={16} /> Role: <span style={{ textTransform: "capitalize", color: "var(--text-primary)" }}>{profile?.role}</span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "10px", fontSize: "0.85rem", color: "var(--text-secondary)" }}>
                <Calendar size={16} /> Joined: {new Date(profile?.registrationDate).toLocaleDateString()}
              </div>
            </div>
          </div>

          {/* Stats Summary */}
          {stats && (
            <div className="glass-card" style={{ padding: "24px" }}>
              <h3 style={{ margin: "0 0 16px", fontSize: "1rem" }}>Storage & Usage</h3>
              <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem", marginBottom: "4px" }}>
                    <span style={{ color: "var(--text-muted)" }}>Storage Used</span>
                    <span>{(stats.storageUsed / (1024 * 1024)).toFixed(2)} MB</span>
                  </div>
                  <div className="progress-bar">
                    <div className="progress-bar-fill" style={{ width: `${Math.min(100, (stats.storageUsed / (500 * 1024 * 1024)) * 100)}%` }} />
                  </div>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
                  <div style={{ background: "var(--bg-input)", padding: "12px", borderRadius: "8px", textAlign: "center" }}>
                    <div style={{ fontSize: "1.5rem", fontWeight: 600, color: "var(--accent)" }}>{stats.uploadCount}</div>
                    <div style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>Uploads</div>
                  </div>
                  <div style={{ background: "var(--bg-input)", padding: "12px", borderRadius: "8px", textAlign: "center" }}>
                    <div style={{ fontSize: "1.5rem", fontWeight: 600, color: "var(--info)" }}>{stats.downloadCount}</div>
                    <div style={{ fontSize: "0.75rem", color: "var(--text-muted)" }}>Downloads</div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Edit Form */}
        <div className="glass-card" style={{ padding: "32px" }}>
          <h2 style={{ margin: "0 0 24px", fontSize: "1.2rem", display: "flex", alignItems: "center", gap: "8px" }}>
            <User size={20} /> Personal Information
          </h2>

          <form onSubmit={handleSaveProfile} style={{ display: "flex", flexDirection: "column", gap: "20px" }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "20px" }}>
              <div className="form-group">
                <label className="form-label">Full Name</label>
                <input type="text" className="form-input" name="fullName" value={formData.fullName} onChange={handleInputChange} />
              </div>
              <div className="form-group">
                <label className="form-label">Username</label>
                <input type="text" className="form-input" name="username" value={formData.username} onChange={handleInputChange} />
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "20px" }}>
              <div className="form-group">
                <label className="form-label">Phone Number</label>
                <input type="text" className="form-input" name="phoneNumber" value={formData.phoneNumber} onChange={handleInputChange} />
              </div>
              <div className="form-group">
                <label className="form-label">Date of Birth</label>
                <input type="date" className="form-input" name="dateOfBirth" value={formData.dateOfBirth} onChange={handleInputChange} />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">Gender</label>
              <select className="form-input" name="gender" value={formData.gender} onChange={handleInputChange}>
                <option value="">Select Gender</option>
                <option value="male">Male</option>
                <option value="female">Female</option>
                <option value="other">Other</option>
                <option value="prefer_not_to_say">Prefer not to say</option>
              </select>
            </div>

            <h3 style={{ margin: "16px 0 8px", fontSize: "1rem", color: "var(--text-primary)" }}>Location</h3>

            <div className="form-group">
              <label className="form-label">Address</label>
              <input type="text" className="form-input" name="address" value={formData.address} onChange={handleInputChange} />
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "20px" }}>
              <div className="form-group">
                <label className="form-label">City</label>
                <input type="text" className="form-input" name="city" value={formData.city} onChange={handleInputChange} />
              </div>
              <div className="form-group">
                <label className="form-label">State</label>
                <input type="text" className="form-input" name="state" value={formData.state} onChange={handleInputChange} />
              </div>
              <div className="form-group">
                <label className="form-label">Country</label>
                <input type="text" className="form-input" name="country" value={formData.country} onChange={handleInputChange} />
              </div>
            </div>

            <div className="form-group" style={{ marginTop: "8px" }}>
              <label className="form-label">Bio</label>
              <textarea className="form-input" name="bio" value={formData.bio} onChange={handleInputChange} rows={4} />
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: "16px" }}>
              <button type="submit" className="btn btn-primary" disabled={saving}>
                {saving ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}

// Needed to avoid undefined error above
import { Shield } from "lucide-react";
