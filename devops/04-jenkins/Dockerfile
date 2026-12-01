# The lab's Jenkins: the official image, plus the docker command, the plugins
# in plugins.txt and the settings in casc.yaml. No setup wizard.
FROM jenkins/jenkins:2.580.3-lts-jdk21

# Only the docker *command* (and its build plugin). It talks to Docker Desktop
# through the socket compose.yaml lends it, so pipelines can build and run images.
COPY --from=docker:29.10.1-cli /usr/local/bin/docker /usr/local/bin/docker
COPY --from=docker:29.10.1-cli /usr/local/libexec/docker/cli-plugins/docker-buildx /usr/local/libexec/docker/cli-plugins/docker-buildx

# Plugins are installed when the image is built, not by clicking.
COPY plugins.txt /usr/share/jenkins/ref/plugins.txt
RUN jenkins-plugin-cli --plugin-file /usr/share/jenkins/ref/plugins.txt

# Settings (Configuration as Code) and the job, both read at every start.
# ".override" makes Jenkins copy the script again each time, so the job
# always follows the Jenkinsfile.
COPY casc.yaml /usr/share/jenkins/casc.yaml
COPY seed-job.groovy /usr/share/jenkins/ref/init.groovy.d/seed-job.groovy.override

ENV CASC_JENKINS_CONFIG=/usr/share/jenkins/casc.yaml \
    JAVA_OPTS="-Djenkins.install.runSetupWizard=false -Xmx768m"
