import java.util.Properties
import java.io.FileInputStream
import java.security.KeyStore

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// ---------- versioning (overridable from CI) ----------
val versionNameArg = (project.findProperty("versionName") as String?) ?: "1.0.0"
val versionCodeArg = (project.findProperty("versionCode") as String?)?.toIntOrNull() ?: 1

android {
    namespace = "com.ukaab.tips"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.ukaab.tips"
        minSdk = 23
        targetSdk = 35
        versionCode = versionCodeArg
        versionName = versionNameArg
    }

    signingConfigs {
        create("release") {
            val ksPassword = System.getenv("KEYSTORE_PASSWORD")
                ?: File(rootDir, "keystore.password.txt").readText().trim()
            val keyPassword = System.getenv("KEY_PASSWORD")
                ?: File(rootDir, "signing-password.txt").readText().trim()

            val keystoreFile = File(rootDir, "keystore.jks")
            val p12File = File(rootDir, "upload-key.p12")

            if (p12File.exists()) {
                // PKCS#12 container holding the upload key
                storeFile = p12File
                storeType = "PKCS12"
                this.storePassword = keyPassword
                this.keyPassword = keyPassword
                keyAlias = firstAlias(p12File, keyPassword)
            } else if (keystoreFile.exists()) {
                storeFile = keystoreFile
                storeType = "JKS"
                this.storePassword = ksPassword
                this.keyPassword = ksPassword
                keyAlias = firstAlias(keystoreFile, ksPassword)
            } else {
                logger.lifecycle("No signing key found - release build will be unsigned")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            isShrinkResources = false
            if (signingConfigs.getByName("release").storeFile != null) {
                signingConfig = signingConfigs.getByName("release")
            }
        }
        debug {
            applicationIdSuffix = ".debug"
        }
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        buildConfig = true
    }
}

/** PKCS#12 needs an explicit alias; read the first one from the store. */
fun firstAlias(file: File, password: String): String {
    val type = if (file.extension.equals("p12", true)) "PKCS12" else "JKS"
    val ks = KeyStore.getInstance(type)
    FileInputStream(file).use { ks.load(it, password.toCharArray()) }
    return ks.aliases().toList().firstOrNull() ?: "ukaab-upload"
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.browser:browser:1.8.0")
    implementation("com.google.androidbrowserhelper:androidbrowserhelper:2.5.0") {
        // sources are not published; keep the jar only
    }
    implementation("com.google.android.material:material:1.12.0")
}
